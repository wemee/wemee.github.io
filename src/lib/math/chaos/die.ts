/**
 * 一顆會滾的骰子。正投影底下，方塊的每一面都是平行四邊形，
 * 所以算出三個軸轉到哪裡，用 transform 照平的畫就好，不必動用 three.js。
 */
import { drawDie } from '../covers/dice';

type V3 = readonly [number, number, number];
/** 三個直的向量：x、y、z 軸各轉到哪裡 */
type Mat = readonly [V3, V3, V3];

export const INK = '#1f3a6e';
export const RED = '#e2321f';
const BODY = '#ffc61a';

const apply = (m: Mat, [x, y, z]: V3): V3 => [
  m[0][0] * x + m[1][0] * y + m[2][0] * z,
  m[0][1] * x + m[1][1] * y + m[2][1] * z,
  m[0][2] * x + m[1][2] * y + m[2][2] * z,
];
const mul = (a: Mat, b: Mat): Mat => [apply(a, b[0]), apply(a, b[1]), apply(a, b[2])];
const spin = (axis: V3, t: number): Mat => {
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const [x, y, z] = axis;
  const k = 1 - c;
  return [
    [x * x * k + c, x * y * k + z * s, x * z * k - y * s],
    [x * y * k - z * s, y * y * k + c, y * z * k + x * s],
    [x * z * k + y * s, y * z * k - x * s, z * z * k + c],
  ];
};

/** x 往右、y 往上、z 朝向看的人。對面兩面加起來是 7 */
const FACES: { n: number; out: V3; right: V3 }[] = [
  { n: 1, out: [0, 1, 0], right: [1, 0, 0] },
  { n: 6, out: [0, -1, 0], right: [1, 0, 0] },
  { n: 2, out: [0, 0, 1], right: [1, 0, 0] },
  { n: 5, out: [0, 0, -1], right: [1, 0, 0] },
  { n: 3, out: [1, 0, 0], right: [0, 0, 1] },
  { n: 4, out: [-1, 0, 0], right: [0, 0, 1] },
];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const CORNERS: V3[] = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x, y, z] as const)));

type P2 = readonly [number, number];
/** 凸包（monotone chain） */
function hull(points: P2[]): P2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P2[]) => {
    const out: P2[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

const H = Math.PI / 2;
/** 把點數 n 轉到上面 */
const UP: Record<number, Mat> = {
  1: spin([1, 0, 0], 0),
  6: spin([1, 0, 0], Math.PI),
  2: spin([1, 0, 0], -H),
  5: spin([1, 0, 0], H),
  3: spin([0, 0, 1], H),
  4: spin([0, 0, 1], -H),
};
/** 從斜上方看下去，上面那一面最大 */
const VIEW = mul(spin([1, 0, 0], 0.98), spin([0, 1, 0], -0.42));

export interface DieState {
  /** 停下來時朝上的點數 */
  face: number;
  /** 離停下來還差多少弧度；0 是停好了 */
  spin: number;
  /** 每次滾的方向不一樣 */
  axis: number;
  /** 離桌面多高，單位是骰子的邊長 */
  lift: number;
}

/** 停好時朝上的是哪一面（測試用），順便就是「看起來最大的那一面」 */
export function shownFace(face: number): number {
  const m = mul(VIEW, UP[face]);
  return FACES.map(({ n, out }) => ({ n, z: apply(m, out)[2] })).sort((a, b) => b.z - a.z)[0].n;
}

/** 中心在 (x, y)，邊長 s px */
export function drawRolling(g: CanvasRenderingContext2D, d: DieState, x: number, y: number, s: number): void {
  const axis: V3 = [Math.cos(d.axis) * 0.8, 0.6, Math.sin(d.axis) * 0.8];
  const m = mul(VIEW, mul(spin(axis, d.spin), UP[d.face]));

  // 影子留在桌上，骰子越高影子越淡越小
  g.save();
  g.globalAlpha = 0.16 / (1 + d.lift * 1.4);
  g.fillStyle = INK;
  g.beginPath();
  g.ellipse(x + s * 0.1, y + s * 0.5, s * (0.82 - d.lift * 0.12), s * (0.4 - d.lift * 0.06), 0, 0, 7);
  g.fill();
  g.restore();

  const cy = y - d.lift * s;
  const seen = FACES.map((f) => ({ ...f, to: apply(m, f.out) })).filter((f) => f.to[2] > 0.03);
  // 外框是八個頂點的凸包，加粗的圓角筆畫就是磨圓的邊
  const rim = hull(CORNERS.map((v) => apply(m, v)).map(([vx, vy]) => [x + (vx * s) / 2, cy - (vy * s) / 2] as const));
  for (const [grow, color] of [[s * 0.1 + 5, INK], [s * 0.1, '#e3a800']] as const) {
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = grow;
    g.lineJoin = 'round';
    g.beginPath();
    rim.forEach((p) => g.lineTo(...p));
    g.closePath();
    g.stroke();
    g.fill();
  }
  /** 之後照平的畫，就會落在這一面上。畫完要 restore */
  const face = (f: (typeof seen)[number]) => {
    const r = apply(m, f.right);
    const u = apply(m, cross(f.out, f.right));
    g.save();
    // canvas 的 y 向下
    g.transform(r[0], -r[1], u[0], -u[1], x + (f.to[0] * s) / 2, cy - (f.to[1] * s) / 2);
  };
  for (const f of seen) {
    face(f);
    drawDie(g, f.n, 0, 0, s * 0.97, BODY, f.n === 1 || f.n === 4 ? RED : INK);
    // 側面暗一點
    const dark = Math.max(0.2 - f.to[1] * 0.28, 0);
    if (dark) {
      g.globalAlpha = dark;
      g.fillStyle = '#8a4b00';
      g.beginPath();
      g.roundRect(-s * 0.485, -s * 0.485, s * 0.97, s * 0.97, s * 0.19);
      g.fill();
    }
    g.restore();
  }
}

/** 角旁邊的小骰子：擲到這幾點，就往這個角走 */
export function drawFaces(g: CanvasRenderingContext2D, faces: readonly number[], x: number, y: number, s: number, { lit = false, column = false } = {}): void {
  const gap = s * 1.22;
  faces.forEach((n, i) => {
    const off = (i - (faces.length - 1) / 2) * gap;
    const [cx, cy] = column ? [x, y + off] : [x + off, y];
    drawDie(g, 0, cx, cy, s + 3, INK, INK);
    drawDie(g, n, cx, cy, s, lit ? BODY : '#fff', n === 1 || n === 4 ? RED : INK);
  });
}
