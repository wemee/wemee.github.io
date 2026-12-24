/** 望遠鏡可以對準的幾組星。初始條件都是 G = 1 的單位；每一組的說法都有測試守著。 */
import { G, type BodyInit } from './NBodyCore';

export interface Target {
  id: string;
  name: string;
  /** 清單上的一句話 */
  line: string;
  /** 剛擺好、還沒人碰的時候說的話 */
  calm: string;
  /** 接在後面的小字；沒有就請人伸手 */
  more?: string;
  softening: number;
  /** 打開時已經跑了幾格，軌跡才會是畫好的。從靜止放手的那幾組是 0 */
  preroll: number;
  /** 半寬、半高（橫的放），鏡頭照這個取景 */
  view: [number, number];
  bodies(): BodyInit[];
}

/** 固定種子的亂數（mulberry32），「一把沙」每次撒出來都一樣 */
function sand(): BodyInit[] {
  let a = 2026;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: BodyInit[] = [];
  while (out.length < 7) {
    const x = next() * 4 - 2;
    const y = next() * 2.4 - 1.2;
    // 有一點同方向的旋轉，才會轉起來，不是全部掉進中間
    out.push({ mass: 0.25 + next() * 0.7, x, y, vx: -0.45 * y + next() * 0.3, vy: 0.45 * x + next() * 0.3 });
  }
  return out;
}

export const TARGETS: readonly Target[] = [
  {
    id: 'eight',
    name: '八字形',
    line: '三顆星追著跑同一個 8 字。穩的，除非你伸手。',
    calm: '三顆星，追著跑同一個 8 字。',
    softening: 0.03,
    preroll: 198,
    view: [1.12, 0.42],
    bodies: () => {
      // Moore 1993 用數值找到、Chenciner 與 Montgomery 2000 證明存在的解；數值取自後者（Simó 算的）
      const [x, y, u, v] = [0.97000436, -0.24308753, 0.93240737, 0.86473146];
      return [
        { mass: 1, x, y, vx: u / 2, vy: v / 2 },
        { mass: 1, x: -x, y: -y, vx: u / 2, vy: v / 2 },
        { mass: 1, x: 0, y: 0, vx: -u, vy: -v },
      ];
    },
  },
  {
    id: 'binary',
    name: '雙星',
    line: '只有兩顆。怎麼放都不會亂。',
    calm: '兩顆星，怎麼繞都不會亂。',
    softening: 0.01,
    preroll: 140,
    view: [0.75, 0.6],
    bodies: () => {
      const v = Math.sqrt((G * 1.6) / 1.1);
      return [
        { mass: 1, x: 0.4125, y: 0, vx: 0, vy: 0.375 * v },
        { mass: 0.6, x: -0.6875, y: 0, vx: 0, vy: -0.625 * v },
      ];
    },
  },
  {
    id: 'moon',
    name: '太陽、行星、月亮',
    line: '也是三顆，卻很穩：月亮離行星夠近，太陽搶不走。',
    calm: '三顆，不一定會亂。',
    more: '月亮貼著行星，太陽搶不走。',
    softening: 0.01,
    preroll: 240,
    view: [2.35, 1.2],
    bodies: () => {
      const planet = 0.04;
      const far = 2;
      const near = 0.18;
      const v = Math.sqrt((G * (1 + planet)) / far);
      return [
        { mass: 1, x: 0, y: 0, vx: 0, vy: 0 },
        { mass: planet, x: far, y: 0, vx: 0, vy: v },
        { mass: 0.0002, x: far + near, y: 0, vx: 0, vy: v + Math.sqrt((G * planet) / near) },
      ];
    },
  },
  {
    id: 'triangle',
    name: '正三角',
    line: '看起來最穩的一個。不用碰，它自己會散。',
    calm: '正三角，看起來最穩。',
    more: '別碰，等著看。',
    softening: 0.03,
    preroll: 110,
    view: [0.8, 0.66],
    bodies: () => {
      // 邊長 1。角速度要把軟化算進去，不然一開始就不是正圓。
      // 頂點座標直接寫，不經過 sin、cos，每個瀏覽器才會一樣
      const r = 1 / Math.sqrt(3);
      const s = 1 + 0.03 * 0.03;
      const w = Math.sqrt((3 * G) / (s * Math.sqrt(s)));
      return [
        [0, r],
        [-0.5, -r / 2],
        [0.5, -r / 2],
      ].map(([x, y]) => ({ mass: 1, x, y, vx: -w * y, vy: w * x }));
    },
  },
  {
    id: 'pythagoras',
    name: '三四五',
    line: '重量 3、4、5，擺在直角三角形的角上，然後放手。',
    calm: '重量 3、4、5，放手。',
    more: '本來擺在直角三角形的三個角上。',
    softening: 0.05,
    preroll: 0,
    view: [3.4, 2.4],
    bodies: () => [
      { mass: 3, x: 1, y: 3, vx: 0, vy: 0 },
      { mass: 4, x: -2, y: -1, vx: 0, vy: 0 },
      { mass: 5, x: 1, y: -1, vx: 0, vy: 0 },
    ],
  },
  {
    id: 'pairs',
    name: '兩對雙星',
    line: '四顆，照樣穩。重點不是幾顆，是離得夠不夠開。',
    calm: '四顆也能穩。',
    more: '兩兩抱緊，彼此離遠一點就好。',
    softening: 0.01,
    preroll: 240,
    view: [2.0, 1.1],
    bodies: () => {
      const inner = 0.4;
      const outer = 3;
      const a = Math.sqrt(G / inner) / 2;
      const b = Math.sqrt((G * 2) / outer) / 2;
      return [
        { mass: 0.5, x: -outer / 2, y: inner / 2, vx: -a, vy: -b },
        { mass: 0.5, x: -outer / 2, y: -inner / 2, vx: a, vy: -b },
        { mass: 0.5, x: outer / 2, y: inner / 2, vx: -a, vy: b },
        { mass: 0.5, x: outer / 2, y: -inner / 2, vx: a, vy: b },
      ];
    },
  },
  {
    id: 'sand',
    name: '一把沙',
    line: '七顆，隨手一撒。亂得最快。',
    calm: '七顆，隨手一撒。',
    more: '看它們多快翻臉。',
    softening: 0.03,
    preroll: 0,
    view: [2.4, 1.6],
    bodies: sand,
  },
];

export const targetById = (id: string): Target => TARGETS.find((t) => t.id === id) ?? TARGETS[0];
