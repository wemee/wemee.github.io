/**
 * 第 5 課的畫：一隻樹懶掛在樹枝上，兩隻手就是泰勒多項式。
 * 只畫，不改狀態；算式在 taylor.ts。樹枝與手臂的中心線都是照公式算出來的，沒有為了好看偏移。
 */
import { clamp } from '@/lib/kit';
import { PAPER, PENS, YELLOW, grain, noise, resample, write, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { LOOSE, poly, reach, type Branch } from './taylor';

const INK = PENS.ink.color;
const RED = PENS.red.color;
const FUR = '#cbced6';
const FACE = '#eceef2';
const MASK = '#7c818d';

export interface Sloth {
  branch: Branch;
  /** 肚子貼在哪裡 */
  a: number;
  /** 手臂的係數；剛貼上去的那幾項還沒長滿，所以不一定等於 branch.series */
  c: readonly number[];
  /** 紙轉過來多少，0 是正面 */
  tilt: number;
  /** 身體晃的角度 */
  sway: number;
  /** 0 睡眼、1 瞪大 */
  wake: number;
  /** 掛在樹枝上的果子，抓到了沒 */
  fruits: readonly { x: number; got: boolean }[];
  /** 身體大小，1 大約 145 px 高 */
  size: number;
  /** 可以抓的黃色肚皮多大，1 是平常。有給就不會小到抓不到 */
  belly?: number;
}

/* ------------------------------------------------ 鏡頭 */

const PHI = 0.62;
export const PSI = 0.4;

/** 把 (實, 虛, 高) 放到紙上。tilt = 0 的時候就是普通的 x、y 圖，虛的那個方向正對著眼睛，看不到 */
export function place(p: Plot, tilt: number, x: number, h: number, y = 0): Pt {
  const [phi, psi] = [PHI * tilt, PSI * tilt];
  const across = x * Math.cos(psi) + y * Math.sin(psi);
  const away = -x * Math.sin(psi) + y * Math.cos(psi);
  return p.px([across, h * Math.cos(phi) + away * Math.sin(phi)]);
}

/* ------------------------------------------------ 樹枝 */

function sample(f: (x: number) => Pt, from: number, to: number, n: number): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => f(from + ((to - from) * i) / n));
}

function strokePath(g: CanvasRenderingContext2D, pts: readonly Pt[], width: number, color: string | CanvasPattern): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  for (const q of pts) g.lineTo(...q);
  g.stroke();
}

/** 一段有樹皮的樹枝 */
export function drawBranch(p: Plot, s: Sloth, size: number): void {
  const { g, box } = p;
  const [x0, x1] = [box.x[0] - 0.2, box.x[1] + 0.2];
  const pts = resample(sample((x) => place(p, s.tilt, x, s.branch.f(x)), x0, x1, 700), 4);
  const w = 7 * size;
  g.save();
  strokePath(g, pts, w, INK);
  strokePath(g, pts, w - 3.4 * size, '#dfe3ec');
  // 樹皮：短短的斜線
  g.strokeStyle = INK;
  g.lineWidth = 1.1;
  g.beginPath();
  for (let i = 4; i < pts.length - 4; i += 5) {
    if (noise(i * 0.7, 5) < -0.1) continue;
    const [x, y] = pts[i];
    const [u, v] = pts[i + 3];
    g.moveTo(x, y - w * 0.18 * noise(i, 8));
    g.lineTo(u, v + w * 0.18 * noise(i, 9));
  }
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 紙的後面 */

/** 一條稜線離多遠（虛數方向）、畫幾條 */
const ROW = 0.1;
const ROWS = 24;

/** 一條稜線。前面的紙色蓋住後面的線，才看得出高低 */
function ridge(p: Plot, s: Sloth, y: number, show: number): void {
  const { g, box } = p;
  const mid = (box.x[0] + box.x[1]) / 2;
  const W = Math.min((box.x[1] - box.x[0]) * 0.85, 7);
  const n = 520;
  const sky = p.h / p.uy + 1;
  const R = s.branch.radius(s.a);
  const pts: Pt[] = [];
  const inside: boolean[] = [];
  for (let i = 0; i <= n; i++) {
    // 奇點都在 x = 0 附近，那裡取密一點
    const k = (i / n) * 2 - 1;
    const x = mid + W * (0.3 * k + 0.7 * k ** 3);
    pts.push(place(p, s.tilt, x, Math.min(s.branch.land(x, y), sky), y));
    inside.push(Math.hypot(x - s.a, y) < R);
  }
  g.save();
  g.globalAlpha = show;
  g.fillStyle = PAPER;
  g.beginPath();
  g.moveTo(pts[0][0], p.h + 9);
  pts.forEach((q) => g.lineTo(...q));
  g.lineTo(pts[n][0], p.h + 9);
  g.fill();
  g.lineJoin = 'round';
  // 越遠越淡。公式的 R 亮著的時候，抱得到的那一塊不淡，底下再墊螢光筆
  const lit = p.lit === 'R';
  const near = 1 - 0.45 * (y / (ROW * ROWS));
  for (const on of [false, true]) {
    g.beginPath();
    pts.forEach((q, i) => {
      if (!i || inside[i] !== on) return;
      g.moveTo(...pts[i - 1]);
      g.lineTo(...q);
    });
    if (on && lit) {
      g.strokeStyle = YELLOW;
      g.lineWidth = 6;
      g.globalAlpha = show * 0.8;
      g.stroke();
    }
    g.strokeStyle = on ? RED : PENS.pencil.color;
    g.lineWidth = on ? (lit ? 1.9 : 1.6) : 1.1;
    g.globalAlpha = show * (on ? (lit ? 1 : near * 0.95) : near * 0.7);
    g.stroke();
  }
  g.restore();
}

/** 紙轉過來之後，紙後面的地形。前面那半剪掉，不然會擋住樹懶 */
export function drawLand(p: Plot, s: Sloth): void {
  if (s.tilt < 0.02) return;
  const show = Math.min(s.tilt * 1.6, 1);
  const rows = s.branch.id === 'wave' ? 13 : ROWS;
  for (let i = rows; i >= 0; i--) ridge(p, s, i * ROW, show);
}

/* ------------------------------------------------ 手臂 */

/** 手臂中心線（px），從肚子走到手放開的地方 */
function armLine(p: Plot, s: Sloth, dir: 1 | -1, from: number, to: number): Pt[] {
  return sample((d) => place(p, s.tilt, s.a + dir * d, poly(s.c, s.a, s.a + dir * d)), from, to, 260);
}

function arm(p: Plot, line: readonly Pt[], size: number, seed: number): void {
  const { g } = p;
  const pts = resample(line, 4);
  if (pts.length < 3) return;
  const w = 18 * size;
  g.save();
  strokePath(g, pts, w + 4, INK);
  strokePath(g, pts, w, FUR);
  const n = pts.length;
  const normal = (i: number): Pt => {
    const [x, y] = pts[Math.max(i - 2, 0)];
    const [u, v] = pts[Math.min(i + 2, n - 1)];
    const len = Math.hypot(u - x, v - y) || 1;
    return [-(v - y) / len, (u - x) / len];
  };
  // 毛：順著手臂往手的方向，下緣深一點
  g.strokeStyle = grain(g, MASK);
  g.lineWidth = Math.max(2.1 * size, 1.2);
  g.beginPath();
  for (let i = 2; i < n - 4; i++) {
    for (const j of [0, 1]) {
      const [nx, ny] = normal(i);
      const side = Math.sign(ny) || 1;
      const off = w * (0.5 - 0.62 * Math.abs(noise(i * 1.9 + j * 50, seed)) ** 0.8) * side;
      const [x, y] = pts[i];
      const [u, v] = pts[i + 3];
      g.moveTo(x + nx * off * 0.8, y + ny * off * 0.8);
      g.lineTo(u + nx * off, v + ny * off);
    }
  }
  g.stroke();
  // 毛邊
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.5 * size, 0.9);
  g.beginPath();
  for (let i = 9; i < n - 8; i += 11) {
    for (const side of [-1, 1]) {
      const [nx, ny] = normal(i);
      const q = Math.min(i + 2, n - 1);
      g.moveTo(pts[i][0] + nx * side * w * 0.52, pts[i][1] + ny * side * w * 0.52);
      g.lineTo(pts[q][0] + nx * side * w * 0.74, pts[q][1] + ny * side * w * 0.74);
    }
  }
  g.stroke();
  hand(g, pts, w, size);
  g.restore();
}

/** 手掌與兩根長爪子，朝手臂最後的方向 */
function hand(g: CanvasRenderingContext2D, pts: readonly Pt[], w: number, size: number): void {
  const [x, y] = pts[pts.length - 1];
  const [px, py] = pts[Math.max(pts.length - 6, 0)];
  g.save();
  g.translate(x, y);
  g.rotate(Math.atan2(y - py, x - px));
  for (const k of [-0.62, 0.06, 0.72]) {
    g.beginPath();
    g.moveTo(-w * 0.1, k * w * 0.62 - w * 0.2);
    g.quadraticCurveTo(w * 1.25, k * w * 0.8 - w * 0.34, w * 1.42, k * w * 0.8 + w * 0.42);
    g.quadraticCurveTo(w * 0.95, k * w * 0.72 + w * 0.06, -w * 0.1, k * w * 0.62 + w * 0.2);
    g.closePath();
    g.fillStyle = PAPER;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1.8 * size, 1);
    g.stroke();
  }
  g.fillStyle = FUR;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, w * 0.6, -1.35, 1.35);
  g.fill();
  g.stroke();
  g.fillRect(-w * 0.4, -w * 0.48, w * 0.6, w * 0.96);
  g.restore();
}

/* ------------------------------------------------ 身體 */

/** 身體掛在 at 底下。size = 1 時大約 130 px 高 */
function body(p: Plot, at: Pt, s: Sloth, size: number): void {
  const { g } = p;
  g.save();
  g.translate(...at);
  g.rotate(s.sway);
  g.scale(size, size);
  g.lineCap = g.lineJoin = 'round';
  const pencil = grain(g, MASK);
  const ink = (width = 2.3) => {
    g.strokeStyle = INK;
    g.lineWidth = width;
    g.stroke();
  };
  /** 形狀裡順著往下的毛，靠右下深一點 */
  const hair = (cx: number, cy: number, rx: number, ry: number, n: number, seed: number) => {
    g.save();
    g.clip();
    g.strokeStyle = pencil;
    g.lineWidth = 2.2;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const u = noise(i * 3.7, seed);
      const v = noise(i * 2.9, seed + 1) * 1.1 + 0.1;
      if (u * 0.5 + v * 0.7 < noise(i * 5.3, seed + 2) * 0.9 - 0.25) continue;
      g.moveTo(cx + u * rx, cy + v * ry);
      g.lineTo(cx + u * rx * 1.14, cy + v * ry + 10);
    }
    g.stroke();
    g.restore();
  };

  // 兩隻短腳，懸空晃
  for (const k of [-1, 1]) {
    g.save();
    g.translate(k * 21, 104);
    g.rotate(-k * 0.2 - s.sway * 1.6);
    for (const j of [-1, 0, 1]) {
      g.beginPath();
      g.moveTo(j * 6 - 2, 22);
      g.quadraticCurveTo(j * 7.5, 40, j * 6 - 5 * k, 44);
      g.quadraticCurveTo(j * 7.5 + 4 * -k, 34, j * 6 + 3, 22);
      g.fillStyle = PAPER;
      g.fill();
      ink(1.6);
    }
    g.beginPath();
    g.ellipse(0, 10, 13, 19, 0, 0, 7);
    g.fillStyle = FUR;
    g.fill();
    ink();
    hair(0, 10, 13, 19, 26, 30 + k);
    g.restore();
  }
  // 肚子
  g.beginPath();
  g.moveTo(-26, 34);
  g.bezierCurveTo(-52, 62, -48, 122, 0, 122);
  g.bezierCurveTo(48, 122, 52, 62, 26, 34);
  g.closePath();
  g.fillStyle = FUR;
  g.fill();
  hair(0, 78, 46, 44, 120, 4);
  g.beginPath();
  g.moveTo(-26, 34);
  g.bezierCurveTo(-52, 62, -48, 122, 0, 122);
  g.bezierCurveTo(48, 122, 52, 62, 26, 34);
  ink();
  // 黃色的肚皮：抓這裡
  g.beginPath();
  for (let i = 0; i <= 20; i++) {
    const t = (i / 20) * 2 * Math.PI;
    const r = (s.belly ? Math.max(17, 11.5 / size) * s.belly : 17) * (1 + 0.05 * Math.sin(t * 2 + 1) + 0.03 * Math.sin(t * 5));
    g.lineTo(Math.cos(t) * r, 88 + Math.sin(t) * r);
  }
  g.fillStyle = YELLOW;
  g.fill();
  write(g, 'a', 0, 87, { size: s.belly ? Math.max(25, 16 / size) : 25, align: 'center', halo: false });

  // 頭
  g.beginPath();
  g.moveTo(-8, -13);
  g.bezierCurveTo(-34, -14, -46, 10, -40, 32);
  g.bezierCurveTo(-34, 60, 34, 60, 40, 32);
  g.bezierCurveTo(46, 10, 34, -14, 8, -13);
  g.lineTo(5, -19);
  g.lineTo(1, -13);
  g.lineTo(-4, -20);
  g.closePath();
  g.fillStyle = FUR;
  g.fill();
  ink();
  hair(0, 20, 40, 32, 60, 9);
  // 臉
  g.beginPath();
  g.moveTo(0, 2);
  g.bezierCurveTo(-20, -8, -34, 8, -32, 26);
  g.bezierCurveTo(-28, 52, 28, 52, 32, 26);
  g.bezierCurveTo(34, 8, 20, -8, 0, 2);
  g.fillStyle = FACE;
  g.fill();
  ink(1.7);
  for (const k of [-1, 1]) {
    // 眼罩往外往下垂
    g.beginPath();
    g.moveTo(k * 6, 19);
    g.bezierCurveTo(k * 8, 8, k * 20, 8, k * 25, 21);
    g.bezierCurveTo(k * 32, 32, k * 27, 38, k * 21, 32);
    g.bezierCurveTo(k * 16, 27, k * 7, 28, k * 6, 19);
    g.fillStyle = MASK;
    g.fill();
    if (s.wake > 0.5) {
      g.beginPath();
      g.arc(k * 14.5, 19, 6, 0, 7);
      g.fillStyle = PAPER;
      g.fill();
      ink(1.5);
      g.beginPath();
      g.arc(k * 14.5, 19, 2.6, 0, 7);
      g.fillStyle = INK;
      g.fill();
    } else {
      g.beginPath();
      g.arc(k * 14.5, 16.5, 5, 0.3, Math.PI - 0.3);
      ink(2.4);
    }
  }
  g.beginPath();
  g.ellipse(0, 27, 6.4, 4.2, 0, 0, 7);
  g.fillStyle = INK;
  g.fill();
  g.beginPath();
  if (s.wake > 0.5) g.ellipse(0, 38.5, 4.2, 4.8, 0, 0, 7);
  else {
    g.moveTo(-13, 32.5);
    g.quadraticCurveTo(0, 44, 13, 32.5);
    g.moveTo(0, 31);
    g.lineTo(0, 37.5);
  }
  ink(2);
  g.restore();
}

/* ------------------------------------------------ 果子 */

function fruit(p: Plot, s: Sloth, x: number, got: boolean): void {
  const { g } = p;
  const [px, py] = place(p, s.tilt, x, s.branch.f(x));
  const r = Math.max(13 * s.size, 9);
  g.save();
  g.translate(px, py);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(r * 0.3, r * 0.7, 0, r * 1.3);
  g.stroke();
  g.beginPath();
  g.moveTo(0, r * 1.5);
  g.bezierCurveTo(-r * 0.5, r * 1.1, -r * 1.25, r * 1.4, -r * 1.05, r * 2.3);
  g.bezierCurveTo(-r * 0.9, r * 3.4, -r * 0.3, r * 3.3, 0, r * 3.1);
  g.bezierCurveTo(r * 0.3, r * 3.3, r * 0.9, r * 3.4, r * 1.05, r * 2.3);
  g.bezierCurveTo(r * 1.25, r * 1.4, r * 0.5, r * 1.1, 0, r * 1.5);
  g.fillStyle = got ? RED : PAPER;
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(r * 0.1, r * 0.95);
  g.quadraticCurveTo(r * 0.7, r * 0.1, r * 1.3, r * 0.75);
  g.quadraticCurveTo(r * 0.7, r * 1.2, r * 0.1, r * 0.95);
  g.fillStyle = got ? PENS.green.color : PAPER;
  g.fill();
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 整張 */

export function drawSloth(p: Plot, s: Sloth): void {
  const { g, box } = p;
  const wide = box.x[1] - box.x[0];
  drawLand(p, s);
  if (p.lit === 'R') drawSpan(p, s);
  drawBranch(p, s, s.size);
  for (const f of s.fruits) if (!f.got) fruit(p, s, f.x, false);
  const ends = ([1, -1] as const).map((dir) => reach(s.branch, s.c, s.a, dir, LOOSE, wide * 1.1));
  // 手再長一點會飛去哪裡
  for (const [i, dir] of ([1, -1] as const).entries()) {
    if (ends[i] >= wide * 1.1) continue;
    const tail = armLine(p, s, dir, ends[i], ends[i] + wide * 0.3);
    const cut = tail.findIndex(([, y]) => y < -30 || y > p.h + 30);
    g.save();
    g.setLineDash([3, 8]);
    strokePath(g, cut < 0 ? tail : tail.slice(0, cut + 1), 2, RED);
    g.restore();
  }
  for (const [i, dir] of ([1, -1] as const).entries()) arm(p, armLine(p, s, dir, 0, Math.max(ends[i], 0.02)), s.size, 11 + i);
  body(p, place(p, s.tilt, s.a, s.branch.f(s.a)), s, s.size);
  // 果子掛在最前面，手機上才不會被頭擋住
  for (const f of s.fruits) if (f.got) fruit(p, s, f.x, true);
}

/* ------------------------------------------------ 公式的 R */

/** 轉過這麼多，就看得到後面的柱子 */
const TURNED = 0.5;

const bellyAt = (p: Plot, s: Sloth, sway = s.sway): Pt => {
  const [x, y] = place(p, s.tilt, s.a, s.branch.f(s.a));
  return [x - Math.sin(sway) * 88 * s.size, y + Math.cos(sway) * 88 * s.size];
};

/** 最近那根柱子的腳。和肚子一樣高、和地面平行著量過去，長短才是對的。牠在晃，柱子不晃 */
function pillarAt(p: Plot, s: Sloth): Pt {
  const [x, y] = s.branch.poles[0];
  const [belly, root, foot] = [bellyAt(p, s, 0), place(p, s.tilt, s.a, 0), place(p, s.tilt, x, 0, y)];
  return [belly[0] + foot[0] - root[0], belly[1] + foot[1] - root[1]];
}

/** 墊在牠後面的：橫軸上抱得到的那一段；紙轉過來就換成柱子 */
function drawSpan(p: Plot, s: Sloth): void {
  const R = s.branch.radius(s.a);
  if (s.tilt >= TURNED && R < Infinity) {
    const [x, y] = pillarAt(p, s);
    p.ink([[x, y], [x, 0]], { pen: 'red', width: 4, seed: 31 });
  } else if (R) {
    const [from, to] = [Math.max(s.a - R, p.box.x[0]), Math.min(s.a + R, p.box.x[1])];
    p.ink([place(p, s.tilt, from, 0), place(p, s.tilt, to, 0)], { pen: 'red', width: 3, seed: 33, part: 'R' });
  }
}

/** 公式的 R 亮著：抱得到的範圍有多大。紙轉過來就從肚子量到柱子，還沒轉就在左右兩邊畫線 */
export function drawRadius(p: Plot, s: Sloth, o: { small: boolean; margin: number; turnable: boolean; bottom: number }): void {
  if (p.lit !== 'R') return;
  const { branch, a, tilt } = s;
  const R = branch.radius(a);
  const turned = tilt >= TURNED;
  const size = o.small ? 20 : 25;
  const say = (text: string, y: number, x = (o.margin + p.w) / 2, align: CanvasTextAlign = 'center') => p.text(text, p.inv([x, y]), { pen: 'red', size, align });
  const top = o.small ? 100 : 108;
  const floor = (x: number) => place(p, tilt, x, 0);
  /** 量出來的數字。墊實心的黃，壓在地形上才讀得到 */
  const text = `R＝${num(R)}`;
  const w = wideOf(text) * size;
  const tag = (x: number, y: number) => {
    p.g.save();
    strokePath(p.g, [[x - w / 2 + 4, y], [x + w / 2 - 4, y]], size * 1.3, YELLOW);
    p.g.restore();
    p.text(text, p.inv([x, y]), { size, align: 'center', halo: false });
  };

  if (R === Infinity) say('沒有柱子，R 無限大', top);
  else if (!R) {
    if (turned) say('柱子就在腳下，R＝0', top, pillarAt(p, s)[0] + 14, 'left');
    else say('柱子就在腳下，R＝0', top);
  } else if (turned) {
    const pillar = pillarAt(p, s);
    const [x, y] = bellyAt(p, s);
    // 從黃肚皮的邊邊開始畫，才不會蓋掉上面的 a
    const k = Math.min((17 * s.size) / Math.hypot(pillar[0] - x, pillar[1] - y), 1);
    p.ink([[x + (pillar[0] - x) * k, y + (pillar[1] - y) * k], pillar], { pen: 'red', width: 4, seed: 32, part: 'R' });
    // 寫在柱子的另一邊，不要壓到牠的臉
    tag(pillar[0] + (pillar[0] < x ? -1 : 1) * (w / 2 + 10), pillar[1] - size * 2);
  } else {
    // 小山底下是空的；最後那根底下掛著牠自己，字寫上面
    say(o.turnable ? '柱子在紙的後面，抓黃點往下拉' : '貼到最後，手就停在這兩條線', branch.id === 'hill' ? floor(a)[1] + (o.small ? 114 : 150) : top);
    let told = false;
    for (const dir of [-1, 1]) {
      const [x, y] = floor(a + dir * R);
      p.ink([[x, y + 34], place(p, tilt, a + dir * R, 1.4)], { pen: 'red', dash: [9, 7], width: 2.4, seed: 34 + dir });
      // 寫在肚子和線的中間；線跑出畫面，就寫在看得到的那一段中間
      const body = floor(a)[0] + dir * 52 * s.size;
      const end = clamp(x, o.margin + 8, p.w - 8);
      if ((end - body) * dir <= w) continue;
      tag((body + end) / 2, y + 44);
      told = true;
    }
    if (told) return;
    // 兩邊都擠不下，就寫在腳底下。矮螢幕的腳底下是貼紙，改寫到線的外面、比較空的那一邊
    const under = place(p, tilt, a, branch.f(a))[1] + 150 * s.size + size * 0.65 + 6;
    if (under + size * 0.65 <= o.bottom) return tag(floor(a)[0], under);
    const [l, r] = [Math.max(floor(a - R)[0], o.margin), Math.min(floor(a + R)[0], p.w)];
    const x = l - o.margin > p.w - r ? l - w / 2 - 10 : r + w / 2 + 10;
    tag(clamp(x, o.margin + w / 2 + 8, p.w - w / 2 - 8), floor(a)[1] + 44);
  }
}

/* ------------------------------------------------ 貼紙 */

export interface Sticker {
  text: string;
  /** 0～1，剛貼上去的還在往下壓 */
  in: number;
  part?: string;
}

const MOST_SHRUNK = 15;
const wideOf = (text: string) => [...text].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 1 : 0.56), 0);

/** 底下那一排貼紙，y 是中心。放不下的時候，新的攤開看得到數字，舊的往左疊成一落 */
export function drawStickers(p: Plot, all: readonly Sticker[], x0: number, x1: number, y: number, size: number): void {
  const { g } = p;
  const GAP = 5;
  const faces = all.map(({ text }) => {
    const wide = wideOf(text);
    const font = Math.max(Math.min(size * 0.52, (size * 0.84) / wide), MOST_SHRUNK);
    return { font, w: Math.max(size, wide * font + 12) };
  });
  // 從最新的往回排，排到剩下的地方只夠疊
  let room = x1 - x0;
  let open = all.length;
  const needs = faces.reduce((n, { w }) => n + w + GAP, -GAP);
  const pile = needs > room ? Math.min(size + (all.length - 4) * 2.5, room * 0.4) : 0;
  while (open > 0 && room - faces[open - 1].w >= pile) room -= faces[--open].w + GAP;
  let left = pile ? x0 + room : x0;
  // 疊起來那堆的邊至少隔 5px，再多就只剩一團墨水。多出來的藏在最上面那張底下
  const span = Math.max(room - GAP - size, 0);
  const edges = Math.min(open - 1, Math.floor(span / 5));
  all.forEach(({ text, in: k, part }, i) => {
    const { font, w } = faces[i];
    let x: number;
    if (i < open) x = x0 + (edges > 0 ? (Math.min(i, edges) / edges) * span : 0) + size / 2;
    else {
      x = left + w / 2;
      left += w + GAP;
    }
    // 公式點到的那張壓在堆裡，就抽出來舉高給你看
    const pulled = i < open && !!part && p.lit === part;
    if (i >= edges && i < open - 1 && !pulled) return;
    const [r, s] = [(i < open && !pulled ? size : w) / 2, size / 2];
    if (pulled) x = Math.max(x, x0 + r);
    if (part) p.hits.push({ part, points: [[x - r, y - s], [x + r, y - s], [x + r, y + s], [x - r, y + s]], area: true });
    g.save();
    g.globalAlpha = Math.min(k * 2, 1);
    g.translate(x, pulled ? y - size * 1.2 : y);
    g.rotate(noise(i * 1.7, 3) * 0.09);
    g.scale(1 + (1 - k) * 0.9, 1 + (1 - k) * 0.9);
    const fold = s * 0.45;
    g.beginPath();
    g.moveTo(-r, -s);
    g.lineTo(r, -s);
    g.lineTo(r, s - fold);
    g.lineTo(r - fold, s);
    g.lineTo(-r, s);
    g.closePath();
    g.fillStyle = part && p.lit === part ? YELLOW : PAPER;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    g.stroke();
    g.beginPath();
    g.moveTo(r, s - fold);
    g.lineTo(r - fold, s - fold);
    g.lineTo(r - fold, s);
    g.stroke();
    // 疊起來那堆只有最上面一張看得到，字太長就只寫刪節號
    if (i >= open - 1 || pulled) write(g, i >= open || pulled || w <= size ? text : '…', 0, -1, { size: font, align: 'center', halo: false });
    g.restore();
  });
}
