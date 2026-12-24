/**
 * 不會動的部分：磨石子地、木桌、紅白格桌布、鐵窗花的影子、繡在布上的店名、珍奶和遙控器。
 * 只在尺寸改變時畫一次，存成一張底圖。
 */
import type { Layout } from '../config';
import { FONT, NAVY, TAU, cast, noise, oval, rounded, sheet, type Ctx } from './pen';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const CHECK = 23;
/** 桌布離桌邊多遠 */
export const HEM = 17;

/** 木桌的範圍。rim：木頭比桌子座標 0 再往外多少，要寬到貼得下紙條 */
const slabOf = (layout: Layout, view: Rect, rim: { x: number; top: number }): Rect =>
  ({ x: -rim.x, y: -rim.top, width: layout.w + rim.x * 2, height: view.y + view.height + rim.top + 40 });

/** 之後畫的都只留在木桌上。用完自己 restore */
export function clipToTable(g: Ctx, layout: Layout, view: Rect, rim: { x: number; top: number }) {
  const { x, y, width, height } = slabOf(layout, view, rim);
  rounded(g, x, y, width, height, 14);
  g.clip();
}

export function drawTable(g: Ctx, layout: Layout, view: Rect, scale: number, rim = { x: 12, top: 12 }) {
  const slab = slabOf(layout, view, rim);
  floor(g, view, slab);
  wood(g, slab);
  cloth(g, layout, scale);
  stitchName(g, layout, scale);
  chopsticks(g, layout);
  sunlight(g, layout, slab, scale);
}

function floor(g: Ctx, view: Rect, slab: Rect) {
  g.fillStyle = '#39423f';
  g.fillRect(view.x, view.y, view.width, view.height);
  // 磨石子
  const chips = ['#5a6660', '#8d948a', '#20292a', '#6b4f43', '#a9a798', '#2f3b3b'];
  const n = Math.round((view.width * view.height) / 260);
  for (let i = 0; i < n; i++) {
    const x = view.x + noise(i) * view.width;
    const y = view.y + noise(i + 0.37) * view.height;
    if (x > slab.x + 4 && x < slab.x + slab.width - 4 && y > slab.y + 4) continue;
    const r = 1.2 + noise(i + 0.71) ** 3 * 6;
    g.fillStyle = chips[Math.floor(noise(i + 0.13) * chips.length)];
    g.beginPath();
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU + noise(i + k * 0.19) * 0.9;
      g.lineTo(x + Math.cos(a) * r * (0.7 + noise(i + k) * 0.5), y + Math.sin(a) * r * 0.8);
    }
    g.fill();
  }
  // 桌子的影子蓋在地上
  for (let i = 5; i > 0; i--) {
    g.fillStyle = 'rgba(8,8,16,.16)';
    rounded(g, slab.x - i * 5 + 8, slab.y - i * 5 + 10, slab.width + i * 10, slab.height + i * 10, 20 + i * 5);
    g.fill();
  }
  g.fillStyle = 'rgba(10,8,20,.34)';
  g.fillRect(view.x, view.y, view.width, view.height);
}

function wood(g: Ctx, s: Rect) {
  g.save();
  // 桌子有厚度
  g.fillStyle = '#3a1d13';
  rounded(g, s.x, s.y + 7, s.width, s.height, 14);
  g.fill();
  rounded(g, s.x, s.y, s.width, s.height, 14);
  g.fillStyle = '#8a5031';
  g.fill();
  g.clip();
  const plank = 92;
  for (let y = s.y, k = 0; y < s.y + s.height; y += plank, k++) {
    g.fillStyle = ['rgba(60,20,8,.14)', 'rgba(255,190,120,.07)', 'rgba(60,20,8,.05)'][k % 3];
    g.fillRect(s.x, y, s.width, plank);
    for (let i = 0; i < 16; i++) {
      const yy = y + noise(k * 31 + i) * plank;
      const bend = (noise(k * 17 + i * 3) - 0.5) * 16;
      g.strokeStyle = i % 3 ? 'rgba(58,22,10,.17)' : 'rgba(255,196,132,.12)';
      g.lineWidth = 0.6 + noise(k * 7 + i) * 1.6;
      g.beginPath();
      g.moveTo(s.x, yy);
      g.bezierCurveTo(s.x + s.width * 0.3, yy + bend, s.x + s.width * 0.6, yy - bend, s.x + s.width, yy + bend * 0.5);
      g.stroke();
    }
    g.fillStyle = 'rgba(38,12,6,.4)';
    g.fillRect(s.x, y - 0.8, s.width, 1.6);
  }
  // 桌緣的反光
  g.strokeStyle = 'rgba(255,214,160,.5)';
  g.lineWidth = 2;
  rounded(g, s.x + 1.5, s.y + 1.5, s.width - 3, s.height, 13);
  g.stroke();
  g.restore();
}

/** 一格一格的織紋。條紋用相乘的，交叉處自然變深，跟真的格子布一樣 */
function weave(scale: number): [HTMLCanvasElement, number] {
  const px = Math.max(1, Math.round(CHECK * scale)) * 2;
  const [c, g] = sheet(px, px);
  const half = px / 2;
  g.fillStyle = '#fcf1df';
  g.fillRect(0, 0, px, px);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#f2978a';
  g.fillRect(0, 0, half, px);
  g.fillRect(0, 0, px, half);
  g.globalCompositeOperation = 'source-over';
  // 斜紋織線
  const step = Math.max(2.2, 2.1 * scale);
  g.lineWidth = Math.max(0.7, scale * 0.7);
  g.save();
  g.beginPath();
  g.rect(half, 0, half, half);
  g.rect(0, half, half, half);
  g.clip();
  g.strokeStyle = 'rgba(255,248,236,.34)';
  for (let i = -px; i < px * 2; i += step) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + px, px);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = 'rgba(120,20,20,.05)';
  for (let i = 0; i < px; i += step) {
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(px, i);
    g.stroke();
  }
  return [c, px / 2 / CHECK];
}

function cloth(g: Ctx, { w, h }: Layout, scale: number) {
  const x = HEM;
  const y = HEM - 2;
  const cw = w - HEM * 2;
  const ch = h - HEM + 2;
  const edge = () => {
    // 布不是完美的直線
    const points: { x: number; y: number }[] = [];
    const side = (x0: number, y0: number, x1: number, y1: number, seed: number) => {
      const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / 70);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const wob = i ? (noise(seed + i) - 0.5) * 4 : 0;
        const nx = Math.sign(y1 - y0);
        points.push({ x: x0 + (x1 - x0) * t + nx * wob, y: y0 + (y1 - y0) * t + (nx ? 0 : wob) });
      }
    };
    side(x, y, x + cw, y, 1);
    side(x + cw, y, x + cw, y + ch, 20);
    side(x + cw, y + ch, x, y + ch, 40);
    side(x, y + ch, x, y, 60);
    g.beginPath();
    points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.closePath();
  };
  for (let i = 4; i > 0; i--) {
    g.save();
    g.translate(i * 1.5, i * 1.6);
    edge();
    g.fillStyle = 'rgba(30,8,14,.13)';
    g.fill();
    g.restore();
  }
  const [tile, tileScale] = weave(scale);
  g.save();
  edge();
  g.clip();
  g.save();
  g.scale(1 / tileScale, 1 / tileScale);
  g.fillStyle = g.createPattern(tile, 'repeat')!;
  g.fillRect(0, 0, w * tileScale, (h + 20) * tileScale);
  g.restore();

  // 收在抽屜裡摺過的痕跡
  const crease = (x0: number, y0: number, x1: number, y1: number) => {
    const vertical = x0 === x1;
    const soft = vertical ? g.createLinearGradient(x0 - 46, 0, x0 + 46, 0) : g.createLinearGradient(0, y0 - 46, 0, y0 + 46);
    soft.addColorStop(0, 'rgba(90,20,60,0)');
    soft.addColorStop(0.49, 'rgba(90,20,60,.13)');
    soft.addColorStop(0.5, 'rgba(255,255,255,.3)');
    soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft;
    if (vertical) g.fillRect(x0 - 46, y0, 92, y1 - y0);
    else g.fillRect(x0, y0 - 46, x1 - x0, 92);
  };
  const [nx, ny] = w > h ? [4, 2] : [2, 4];
  for (let i = 1; i < nx; i++) crease((w * i) / nx, 0, (w * i) / nx, h + 20);
  for (let i = 1; i < ny; i++) crease(0, (h * i) / ny, w, (h * i) / ny);

  // 收邊與車線
  edge();
  g.strokeStyle = '#fbeedb';
  g.lineWidth = 15;
  g.stroke();
  edge();
  g.strokeStyle = 'rgba(120,40,40,.22)';
  g.lineWidth = 1;
  g.stroke();
  g.restore();
  g.save();
  g.setLineDash([5, 3.4]);
  g.strokeStyle = '#d8584c';
  g.lineWidth = 1.5;
  g.strokeRect(x + 4.4, y + 4.4, cw - 8.8, ch - 8.8);
  g.restore();
}

/** 「防線」兩個字用深藍線繡在布上，線頭還連著一根針 */
function stitchName(g: Ctx, { w, h }: Layout, scale: number) {
  const wide = w >= h;
  const size = wide ? 104 : 92;
  // 直桌的上半張是第一條路，大字「連鎖」會跳在那裡，店名繡在下面
  const at = wide ? { x: 58, y: h - 74 } : { x: w * 0.1, y: h * 0.76 };
  const k = scale * 1.2;
  const [c, t] = sheet((size * 2.3) * k, size * 1.4 * k);
  t.scale(k, k);
  t.font = `${size}px ${FONT}`;
  t.textBaseline = 'middle';
  t.lineJoin = 'round';
  t.fillStyle = t.strokeStyle = NAVY;
  t.lineWidth = size * 0.035;
  t.strokeText('防線', 8, size * 0.7);
  t.fillText('防線', 8, size * 0.7);
  // 緞面繡：一根一根的線
  t.globalCompositeOperation = 'source-atop';
  for (let i = -size; i < size * 4; i += 1.9) {
    t.strokeStyle = Math.round(i / 1.9) % 2 ? 'rgba(160,182,255,.42)' : 'rgba(8,10,36,.34)';
    t.lineWidth = 0.9;
    t.beginPath();
    t.moveTo(i, 0);
    t.lineTo(i - size * 0.5, size * 1.4);
    t.stroke();
  }
  t.globalCompositeOperation = 'source-over';
  const put = (dx: number, dy: number) => g.drawImage(c, at.x - 8 + dx, at.y - size * 0.7 + dy, c.width / k, c.height / k);
  g.save();
  g.globalAlpha = 0.3;
  put(1.6, 2.2);
  g.globalAlpha = 1;
  put(0, 0);
  g.restore();

  // 線頭與針
  const [sx, sy] = [at.x + size * 1.9, at.y + size * 0.3];
  const [nx, ny] = [sx + 74, sy - 6];
  const thread = () => {
    g.beginPath();
    g.moveTo(sx, sy);
    g.bezierCurveTo(sx + 20, sy + 22, sx + 34, sy - 34, sx + 48, sy - 8);
    g.bezierCurveTo(sx + 56, sy + 12, sx + 66, sy + 8, nx, ny);
  };
  g.save();
  g.lineCap = 'round';
  g.translate(1.5, 2.2);
  thread();
  g.strokeStyle = 'rgba(50,10,40,.25)';
  g.lineWidth = 2.4;
  g.stroke();
  g.translate(-1.5, -2.2);
  thread();
  g.strokeStyle = NAVY;
  g.lineWidth = 2;
  g.stroke();
  g.translate(nx, ny);
  g.rotate(-0.42);
  g.fillStyle = 'rgba(50,10,40,.28)';
  g.beginPath();
  g.ellipse(27, 7, 28, 1.8, 0.05, 0, TAU);
  g.fill();
  const steel = g.createLinearGradient(0, -2, 0, 2);
  steel.addColorStop(0, '#fff');
  steel.addColorStop(1, '#7d8594');
  g.fillStyle = steel;
  g.beginPath();
  g.moveTo(-4, -2);
  g.lineTo(54, 0);
  g.lineTo(-4, 2);
  g.arc(-4, 0, 2, Math.PI / 2, -Math.PI / 2);
  g.fill();
  g.fillStyle = NAVY;
  g.fillRect(-3, -0.7, 6, 1.4);
  g.restore();
}

/** 吃到一半的筷子，螞蟻可以踩過去 */
function chopsticks(g: Ctx, { w, h, cake }: Layout) {
  const wide = w >= h;
  const [x, y, a] = wide ? [cake.x + 118, h - 66, -0.16] : [w * 0.42, h - 74, -0.12];
  g.save();
  g.translate(x, y);
  g.rotate(a);
  for (const [dy, da] of [[0, 0], [11, 0.045]]) {
    g.save();
    g.translate(0, dy);
    g.rotate(da);
    const stick = () => {
      g.beginPath();
      g.moveTo(0, -3.4);
      g.lineTo(186, -1.6);
      g.quadraticCurveTo(189, 0, 186, 1.6);
      g.lineTo(0, 3.4);
      g.closePath();
    };
    g.translate(4, 5);
    stick();
    g.fillStyle = 'rgba(46,18,52,.26)';
    g.fill();
    g.translate(-4, -5);
    stick();
    const s = g.createLinearGradient(0, -3, 0, 3);
    s.addColorStop(0, '#e9b06f');
    s.addColorStop(1, '#b06f36');
    g.fillStyle = s;
    g.fill();
    g.fillStyle = '#c23327';
    g.fillRect(0, -3.4, 34, 6.8);
    g.fillStyle = '#f4c445';
    g.fillRect(36, -3.3, 3, 6.6);
    g.restore();
  }
  g.restore();
}

/** 封膜珍奶，從上面看 */
export function drawCup(g: Ctx, x: number, y: number, r: number) {
  // 水漬
  g.save();
  g.strokeStyle = 'rgba(140,70,40,.2)';
  g.lineWidth = 4;
  oval(g, x + 7, y + 13, r * 1.02, r * 0.98);
  g.stroke();
  g.restore();
  cast(g, x, y + 4, r * 0.9, 62, 0.3);
  const up = 13;
  // 杯身往下縮，看得到一圈奶茶
  const body = g.createLinearGradient(x - r, 0, x + r, 0);
  body.addColorStop(0, '#d9a77a');
  body.addColorStop(0.35, '#c98f5f');
  body.addColorStop(1, '#8d5636');
  g.fillStyle = body;
  g.beginPath();
  g.ellipse(x, y + 5, r * 0.84, r * 0.8, 0, 0, TAU);
  g.fill();
  g.beginPath();
  g.moveTo(x - r, y - up);
  g.lineTo(x - r * 0.84, y + 5);
  g.lineTo(x + r * 0.84, y + 5);
  g.lineTo(x + r, y - up);
  g.fill();
  for (let i = 0; i < 13; i++) {
    const a = 0.25 + (i / 12) * (Math.PI - 0.5);
    g.fillStyle = '#2b130d';
    oval(g, x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.68 + 2, 4.2, 3.6);
    g.fill();
  }
  // 封膜
  oval(g, x, y - up, r * 1.03, r * 0.98);
  g.fillStyle = '#fff7ea';
  g.fill();
  oval(g, x, y - up, r * 0.94, r * 0.89);
  const film = g.createLinearGradient(x - r, y - up - r, x + r, y - up + r);
  film.addColorStop(0, '#f6cf57');
  film.addColorStop(1, '#eda528');
  g.fillStyle = film;
  g.fill();
  g.save();
  oval(g, x, y - up, r * 0.94, r * 0.89);
  g.clip();
  // 封膜上印的一圈珍珠
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    g.fillStyle = i % 2 ? '#c9442f' : '#fff7ea';
    oval(g, x + Math.cos(a) * r * 0.75, y - up + Math.sin(a) * r * 0.71, 3.6);
    g.fill();
  }
  g.fillStyle = '#8a2f1e';
  g.font = `${r * 0.62}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.save();
  g.translate(x - 5, y - up + 6);
  g.rotate(-0.25);
  g.fillText('珍奶', 0, 0);
  g.restore();
  g.fillStyle = 'rgba(255,255,255,.4)';
  g.beginPath();
  g.ellipse(x - r * 0.4, y - up - r * 0.45, r * 0.5, r * 0.15, -0.7, 0, TAU);
  g.fill();
  g.restore();
  // 吸管
  g.save();
  g.translate(x + 8, y - up - 10);
  g.rotate(-0.7);
  g.fillStyle = 'rgba(70,20,20,.25)';
  g.fillRect(3, -1, 40, 10);
  const straw = g.createLinearGradient(0, -5, 0, 5);
  straw.addColorStop(0, '#ff9d92');
  straw.addColorStop(0.5, '#e2453a');
  straw.addColorStop(1, '#a62b26');
  g.fillStyle = straw;
  g.fillRect(0, -5, 38, 10);
  oval(g, 38, 0, 2.6, 5);
  g.fillStyle = '#5b1512';
  g.fill();
  oval(g, 0, 0, 2.4, 5);
  g.fillStyle = '#e2453a';
  g.fill();
  g.restore();
}

/** 遙控器，而且還包著保鮮膜 */
export function drawRemote(g: Ctx, { props }: Layout) {
  const mid = props.remote[1];
  g.save();
  g.translate(mid.x, mid.y);
  g.rotate(props.remoteAngle);
  g.save();
  g.rotate(-props.remoteAngle);
  g.translate(8, 7);
  g.rotate(props.remoteAngle);
  g.fillStyle = 'rgba(46,18,52,.3)';
  rounded(g, -52, -17, 104, 34, 9);
  g.fill();
  g.restore();
  g.fillStyle = '#15161c';
  rounded(g, -52, -14, 104, 32, 9);
  g.fill();
  const shell = g.createLinearGradient(0, -17, 0, 17);
  shell.addColorStop(0, '#474b58');
  shell.addColorStop(1, '#2b2d37');
  g.fillStyle = shell;
  rounded(g, -52, -18, 104, 33, 9);
  g.fill();
  const key = (x: number, y: number, c: string, r = 3.4) => {
    g.fillStyle = c;
    oval(g, x, y, r);
    g.fill();
  };
  key(-41, -8, '#e2453a', 4);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) key(-25 + i * 10.5, -10.5 + j * 9, '#c9ccd6', 3);
  key(31, -1.5, '#8f94a4', 10);
  key(31, -1.5, '#333643', 5);
  // 保鮮膜的皺褶
  g.strokeStyle = 'rgba(255,255,255,.35)';
  g.lineWidth = 1;
  for (const [a, b, c, d] of [[-50, -14, -30, 12], [-10, -17, 4, 14], [12, -16, 20, 13], [44, -15, 34, 12]]) {
    g.beginPath();
    g.moveTo(a, b);
    g.quadraticCurveTo((a + c) / 2 + 5, (b + d) / 2, c, d);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,.16)';
  g.beginPath();
  g.moveTo(-46, -16);
  g.lineTo(-8, -16);
  g.lineTo(-24, 13);
  g.lineTo(-50, 13);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.3)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(52 * s, -13);
    g.lineTo(59 * s, -17);
    g.lineTo(57 * s, -4);
    g.lineTo(61 * s, 6);
    g.lineTo(52 * s, 11);
    g.fill();
  }
  g.restore();
}

/** 午後斜光。整張桌子先暗一層，窗戶的形狀挖亮，鐵窗花的影子留在裡面 */
function sunlight(g: Ctx, { w, h, cake }: Layout, slab: Rect, scale: number) {
  // 先畫小張再放大，邊緣自然就是軟的
  const k = Math.min(scale, 1) * 0.32;
  const [c, s] = sheet(slab.width * k, (h + 260) * k);
  s.scale(k, k);
  s.translate(-slab.x, -slab.y);
  s.fillStyle = 'rgba(74,44,120,.3)';
  s.fillRect(slab.x, slab.y, slab.width, h + 260);

  const wide = w >= h;
  const pw = wide ? 212 : 178;
  const ph = wide ? 236 : 232;
  s.save();
  s.translate(cake.x + (wide ? -40 : -10), cake.y + (wide ? -6 : -20));
  s.transform(1, -0.1, -0.42, 1, 0, 0);
  const cols = wide ? [-1, 0, 1] : [-0.5, 0.5];
  const rows = wide ? [-0.5, 0.5] : [-1, 0, 1];
  const pane = (cx: number, cy: number) => s.fillRect(cx - pw / 2 + 7, cy - ph / 2 + 7, pw - 14, ph - 14);
  s.globalCompositeOperation = 'destination-out';
  for (const i of cols) for (const j of rows) pane(i * pw, j * ph);
  s.globalCompositeOperation = 'source-over';
  s.strokeStyle = 'rgba(84,38,110,.16)';
  s.lineCap = 'round';
  for (const i of cols) for (const j of rows) grille(s, i * pw, j * ph, pw - 14, ph - 14);
  s.restore();

  g.save();
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  rounded(g, slab.x, slab.y, slab.width, slab.height, 14);
  g.clip();
  g.globalCompositeOperation = 'multiply';
  g.drawImage(c, slab.x, slab.y, slab.width, h + 260);
  // 亮的地方偏暖
  g.globalCompositeOperation = 'soft-light';
  const warm = g.createRadialGradient(cake.x - 60, cake.y - 40, 40, cake.x, cake.y, Math.max(w, h) * 0.62);
  warm.addColorStop(0, 'rgba(255,222,130,.8)');
  warm.addColorStop(0.55, 'rgba(255,200,130,.25)');
  warm.addColorStop(1, 'rgba(90,30,120,.3)');
  g.fillStyle = warm;
  g.fillRect(slab.x, slab.y, slab.width, slab.height);
  g.restore();
}

/** 老公寓的鐵窗花：直條中間嵌一朵四瓣花 */
function grille(s: Ctx, x: number, y: number, w: number, h: number) {
  s.save();
  s.translate(x, y);
  s.lineWidth = 4.6;
  const r = w * 0.3;
  s.beginPath();
  s.arc(0, 0, r, 0, TAU);
  s.stroke();
  // 花瓣畫在同一條路徑裡，交疊的地方才不會變深
  s.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU;
    const tip = { x: Math.cos(a) * r, y: Math.sin(a) * r };
    const side = (k: number) => ({ x: Math.cos(a + k * 0.62) * r * 0.66, y: Math.sin(a + k * 0.62) * r * 0.66 });
    s.moveTo(0, 0);
    s.quadraticCurveTo(side(1).x, side(1).y, tip.x, tip.y);
    s.quadraticCurveTo(side(-1).x, side(-1).y, 0, 0);
  }
  s.stroke();
  s.beginPath();
  for (const k of [-0.375, -0.125, 0.125, 0.375]) {
    const bx = k * w;
    const cut = Math.sqrt(Math.max(r * r - bx * bx, 0));
    s.moveTo(bx, -h / 2);
    s.lineTo(bx, -cut);
    s.moveTo(bx, cut);
    s.lineTo(bx, h / 2);
  }
  for (const k of [-0.36, 0.36]) {
    s.moveTo(-w / 2, k * h);
    s.lineTo(w / 2, k * h);
  }
  s.stroke();
  s.restore();
}
