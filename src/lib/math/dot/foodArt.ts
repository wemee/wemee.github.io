/**
 * 十五盤小吃和一杯白開水。每一盤都畫在同一個座標裡：盤子的圓心是 (0, 0)、半徑 100，
 * 用 drawFood(g, 'tofu') 畫之前自己先 translate、scale。畫一次不便宜，畫面上用 tasteDraw 存起來的圖。
 */
import { PAPER, brush, type Pt } from '../paper/pen';
import { C, Crayon, TAU, flow, oval } from './crayon';
import type { FoodId } from './taste';

/** 側面看的碗：碗口 cy，寬 rx。inside 畫碗裡的東西，會被碗的前緣擋住 */
function bowl(c: Crayon, cy: number, rx: number, deep: number, color: string, soup: string | null, inside: () => void): void {
  const mouth = oval(0, cy, rx, rx * 0.27);
  if (soup) c.fill(mouth, soup, 0.7, 0.4);
  else c.blank(mouth);
  c.line(oval(0, cy, rx, rx * 0.27, Math.PI, TAU));
  inside();
  const front = [...oval(0, cy, rx, rx * 0.27, Math.PI, 0), ...flow([[rx, cy], [rx * 0.86, cy + deep * 0.55], [rx * 0.42, cy + deep], [-rx * 0.42, cy + deep], [-rx * 0.86, cy + deep * 0.55], [-rx, cy]])];
  c.fill(front, color, 0.55, 0.16);
  c.line(oval(0, cy, rx, rx * 0.27, Math.PI, 0));
  c.line(flow([[rx, cy], [rx * 0.86, cy + deep * 0.55], [rx * 0.42, cy + deep], [-rx * 0.42, cy + deep], [-rx * 0.86, cy + deep * 0.55], [-rx, cy]]));
  c.line([[-rx * 0.4, cy + deep], [-rx * 0.36, cy + deep + 9], [rx * 0.36, cy + deep + 9], [rx * 0.4, cy + deep]], 4.5);
}

/** 一塊炸豆腐：看得到上面、左面、右面 */
function cube(c: Crayon, x: number, y: number, s: number): void {
  const h = s * 0.5;
  const top: Pt[] = [[x, y - h], [x + s, y], [x, y + h], [x - s, y]];
  const left: Pt[] = [[x - s, y], [x, y + h], [x, y + h + s * 0.95], [x - s, y + s * 0.95]];
  const right: Pt[] = [[x + s, y], [x, y + h], [x, y + h + s * 0.95], [x + s, y + s * 0.95]];
  c.fill(left, C.brown, 0.8, 0.5);
  c.fill(right, C.brown, 0.6, 0.32);
  c.fill(top, C.orange, 0.5, 0.3);
  c.line([...top, top[0]]);
  c.line([left[0], left[3], left[2], right[3], right[0]]);
  c.line([left[1], left[2]]);
  c.dot(x - s * 0.5, y + s * 0.85, 3, C.brown);
  c.dot(x + s * 0.45, y + s * 0.6, 3, C.brown);
}

const ART: Record<FoodId, (c: Crayon) => void> = {
  tofu(c) {
    for (const x of [-34, 2, 38]) c.line(flow([[x, -46], [x - 9, -57], [x + 8, -69], [x - 3, -84]]), 5, C.green);
    cube(c, -30, -8, 28);
    cube(c, 32, -10, 28);
    cube(c, 2, 14, 30);
    // 泡菜
    for (const [x, y, t] of [[-52, 56, 0.3], [-40, 62, -0.4], [50, 54, -0.2], [62, 46, 0.5]] as const) c.line(oval(x, y, 15, 5, 0, Math.PI, t), 5, C.green);
    c.line(oval(-46, 50, 11, 5, 0, Math.PI), 5, C.red);
  },

  hotpot(c) {
    c.steam(-26, -44);
    c.steam(4, -50);
    c.steam(32, -44);
    // 兩邊的耳朵
    for (const s of [-1, 1]) c.line(flow([[s * 70, -6], [s * 90, -8], [s * 88, 14], [s * 68, 12]]), 6);
    const wall = [...oval(0, -8, 72, 25, Math.PI, 0), ...flow([[72, -8], [66, 28], [40, 52], [-40, 52], [-66, 28], [-72, -8]])];
    c.fill(wall, C.grey, 0.75, 0.3);
    c.line(flow([[72, -8], [66, 28], [40, 52], [-40, 52], [-66, 28], [-72, -8]]));
    c.shape(oval(0, -8, 72, 25), C.red, { alpha: 0.9, base: 0.62 });
    c.line(flow([[-4, -32], [14, -16], [-12, -2], [3, 16]]), 5);
    // 白湯那一半
    c.fill([...oval(0, -8, 67, 21, -Math.PI / 2 + 0.1, Math.PI / 2 - 0.1), ...flow([[3, 13], [-10, -2], [14, -16], [-2, -28]])], C.orange, 0.3, 0.12);
    c.line(flow([[-4, -31], [14, -16], [-12, -2], [3, 15]]), 5);
    // 辣椒
    c.line(flow([[-48, -8], [-38, -14], [-26, -10]]), 7, C.red);
    c.line(flow([[-40, 4], [-30, 2], [-22, 6]]), 7, '#8d1c10');
    c.dot(-50, -17, 3.5, '#8d1c10');
    c.dot(38, -12, 6, C.green);
    c.dot(28, -2, 4, C.grey);
  },

  oyster(c) {
    const egg = flow([[-74, 6], [-62, -30], [-24, -46], [16, -40], [54, -44], [76, -12], [66, 26], [34, 46], [-12, 42], [-50, 44]], true);
    c.shape(egg, C.orange, { alpha: 0.55, base: 0.24 });
    c.fill(flow([[-52, 16], [-30, -4], [6, -8], [40, 0], [56, 20], [26, 30], [-10, 26], [-32, 32]], true), C.red, 0.85, 0.5);
    for (const [x, y, t] of [[-34, -18, -0.4], [6, -24, 0.2], [44, -16, 0.5], [-8, 12, 0]] as const) {
      c.shape(oval(x, y, 17, 12, 0, TAU, t), C.grey, { alpha: 0.7, base: 0.3, width: 4 });
      c.line(oval(x, y, 10, 6, 0.3, 2.6, t), 3);
    }
    c.line(flow([[-60, -8], [-48, -2], [-52, 8]]), 6, C.green);
    c.line(flow([[24, 18], [36, 12], [46, 22]]), 6, C.green);
    c.line(flow([[16, -38], [22, -28], [32, -30]]), 6, C.green);
  },

  balls(c) {
    const pile: [number, number, number, string][] = [[-44, 22, 27, C.orange], [44, 24, 27, C.orange], [0, 30, 28, C.purple], [-23, -14, 27, C.purple], [25, -14, 28, C.orange], [1, -48, 25, C.orange]];
    for (const [x, y, r, color] of pile) {
      c.shape(oval(x, y, r, r * 0.96), color, { alpha: 0.7, base: 0.42 });
      c.line(oval(x, y, r * 0.66, r * 0.6, 3.5, 4.6), 4, PAPER);
    }
  },

  boba(c) {
    c.line([[14, -84], [4, -40]], 13);
    c.line([[13, -80], [5, -44]], 6, C.red);
    const cup: Pt[] = [[-38, -44], [38, -44], [28, 66], [-28, 66]];
    c.fill(cup, C.brown, 0.55, 0.3);
    // 上面那層奶
    c.fill([[-38, -44], [38, -44], [37, -30], [-37, -30]], C.brown, 0.12, 0.05);
    for (const [x, y] of [[-20, 57], [-6, 58], [8, 58], [21, 56], [-14, 46], [1, 46], [15, 45], [-22, 40], [24, 38], [-4, 33], [9, 28], [-15, 24]] as const) c.dot(x, y, 7.5, '#2c2430');
    c.line([cup[0], cup[3], cup[2], cup[1]]);
    c.fill([[-45, -56], [45, -56], [40, -43], [-40, -43]], C.blue, 0.3, 0.1);
    c.line([[-45, -56], [45, -56], [40, -43], [-40, -43], [-45, -56]]);
  },

  tanghulu(c) {
    const t = -0.86;
    const at = (d: number): Pt => [Math.cos(t) * d, Math.sin(t) * d];
    c.line([at(-88), at(80)], 6, C.brown);
    [-40, -4, 32].forEach((d, i) => {
      const [x, y] = at(d);
      c.shape(oval(x, y, 25, 24), C.red, { alpha: 0.9, base: 0.62 });
      c.line(oval(x, y, 15, 15, 3.4, 4.5), 5, PAPER);
      if (i === 2) c.line(flow([[x + 10, y - 22], [x + 18, y - 30], [x + 26, y - 26]]), 5, C.green);
    });
    // 流下來的糖
    c.line(flow([[-38, 52], [-44, 60], [-40, 68]]), 4, C.red);
  },

  wheel(c) {
    const pie = (x: number, y: number, r: number) => {
      c.shape(oval(x, y + 20, r, r * 0.72), C.brown, { alpha: 0.7, base: 0.4 });
      c.fill([[x - r, y], [x + r, y], [x + r, y + 20], [x - r, y + 20]], C.brown, 0.7, 0.4);
      c.line([[x - r, y], [x - r, y + 21]]);
      c.line([[x + r, y], [x + r, y + 21]]);
      c.shape(oval(x, y, r, r * 0.72), C.orange, { alpha: 0.65, base: 0.4 });
      c.line(oval(x, y, r * 0.78, r * 0.55), 3.4, C.brown);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.3;
        c.line([[x + Math.cos(a) * r * 0.26, y + Math.sin(a) * r * 0.18], [x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.46]], 4, C.brown);
      }
    };
    pie(20, -26, 44);
    pie(-18, 14, 48);
    // 咬一口，紅豆
    c.fill(flow([[6, 38], [20, 20], [36, 18], [44, 34], [32, 52], [14, 54]], true), '#6d2230', 0.95, 0.7);
    c.line(flow([[2, 50], [6, 36], [18, 34], [22, 22], [32, 22], [30, 14]]), 5);
    for (const [x, y] of [[18, 44], [28, 38], [32, 28], [24, 50]] as const) c.dot(x, y, 4, '#4a1420');
  },

  ice(c) {
    const heap = flow([[-58, 6], [-46, -26], [-18, -58], [6, -68], [28, -50], [50, -22], [60, 6]]);
    c.fill([...heap, [0, 24]], C.blue, 0.35, 0.1);
    c.line(heap);
    // 芒果醬與芒果丁
    c.fill(flow([[-30, -44], [6, -70], [34, -44], [42, -18], [26, -22], [18, -6], [4, -24], [-10, -4], [-20, -26], [-36, -18]], true), C.orange, 0.85, 0.6);
    for (const [x, y, s] of [[-40, -6, 14], [-14, -2, 13], [14, 0, 14], [40, -4, 13], [-4, -44, 13], [22, -28, 12]] as const) c.shape([[x - s, y - s * 0.7], [x + s * 0.8, y - s], [x + s, y + s * 0.8], [x - s * 0.8, y + s]], C.orange, { alpha: 0.95, base: 0.72, width: 4 });
    bowl(c, 14, 66, 42, C.blue, null, () => {
      for (const x of [-34, -6, 24]) c.shape([[x - 12, 2], [x + 11, 0], [x + 12, 20], [x - 11, 20]], C.orange, { alpha: 0.95, base: 0.72, width: 4 });
    });
  },

  douhua(c) {
    bowl(c, -8, 72, 52, C.blue, C.brown, () => {
      const curd = flow([[-50, -8], [-34, -26], [-8, -20], [12, -30], [40, -22], [52, -6], [30, 6], [-30, 6]], true);
      c.blank(curd);
      c.line(curd);
      c.line(flow([[-20, -10], [0, -14], [16, -8]]), 3.4, C.grey);
      for (const [x, y] of [[-26, -20], [-12, -24], [26, -20], [36, -10], [2, -2], [-34, -8]] as const) c.shape(oval(x, y, 9, 6.5, 0, TAU, x / 30), C.brown, { alpha: 0.8, base: 0.5, width: 3.2 });
    });
    c.line(oval(0, 14, 50, 14, 0.5, 2.64), 4, C.blue);
  },

  melon(c) {
    const rind = [...oval(0, -34, 78, 86, 0.12, Math.PI - 0.12)];
    c.fill(rind, C.green, 0.95, 0.62);
    const white = oval(0, -34, 66, 71, 0.13, Math.PI - 0.13);
    c.blank([...white]);
    const flesh = oval(0, -34, 60, 63, 0.14, Math.PI - 0.14);
    c.fill(flesh, C.red, 0.9, 0.6);
    c.line([...rind, rind[0]]);
    for (const [x, y] of [[-34, -10], [-12, -6], [12, -8], [34, -10], [-20, 10], [2, 12], [22, 8]] as const) c.shape(oval(x, y, 3, 6, 0, TAU, -x / 60), C.ink, { alpha: 1, base: 1, width: 3 });
  },

  clam(c) {
    c.steam(-30, -50, 28);
    c.steam(34, -52, 28);
    bowl(c, 0, 74, 50, C.blue, C.grey, () => {
      // 打開的蛤蜊：扇形的殼，肋從殼頂散開
      const shell = (x: number, y: number, r: number, t: number) => {
        const rib = (a: number, k: number): Pt => [x + Math.cos(a + t) * r * k, y + Math.sin(a + t) * r * k * 0.95];
        const edge = Array.from({ length: 19 }, (_, i) => rib(Math.PI + 0.12 + ((Math.PI - 0.24) * i) / 18, i % 3 ? 1.04 : 0.95));
        c.shape([...edge, [x + 7, y + 6], [x - 7, y + 6]], C.brown, { alpha: 0.45, base: 0.2 });
        for (const a of [3.6, 4.15, 4.71, 5.27, 5.82]) c.line([rib(a, 0.25), rib(a, 0.82)], 3.4, C.brown);
      };
      shell(-36, 6, 32, -0.4);
      shell(38, 7, 30, 0.4);
      shell(2, 10, 38, 0.02);
      // 薑絲
      c.line(flow([[-58, 2], [-46, 8], [-38, 6]]), 5, C.orange);
      c.line(flow([[52, 6], [58, 0], [64, 2]]), 5, C.green);
    });
    c.line(oval(0, 22, 52, 14, 0.5, 2.64), 4, C.blue);
  },

  cuke(c) {
    const slice = (x: number, y: number, r: number, turn: number) => {
      const back = oval(x - 11, y + 9, r, r * 0.9, -1.9, 4.4, turn);
      c.shape(back, C.green, { alpha: 0.95, base: 0.7 });
      c.shape(oval(x, y, r, r * 0.9, -1.9, 4.4, turn), C.green, { alpha: 0.35, base: 0.16 });
      c.line(oval(x, y, r * 0.78, r * 0.7, 0, TAU, turn), 3, C.green);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + turn;
        c.line([[x + Math.cos(a) * r * 0.26, y + Math.sin(a) * r * 0.24], [x + Math.cos(a) * r * 0.48, y + Math.sin(a) * r * 0.43]], 4.5, C.green);
      }
    };
    slice(30, -34, 30, 0.4);
    slice(-30, -20, 31, 1);
    slice(12, 24, 33, 0.1);
    // 辣椒圈與蒜末
    c.line(oval(-42, 36, 10, 8), 6, C.red);
    c.line(oval(56, 20, 8, 7), 6, C.red);
    for (const [x, y] of [[-20, 48], [-58, 18], [50, 46], [-2, -56]] as const) c.line([[x - 4, y], [x + 4, y + 3]], 6, C.grey);
  },

  egg(c) {
    const egg = flow([[0, -66], [34, -44], [52, 6], [36, 48], [0, 62], [-36, 48], [-52, 6], [-34, -44]], true);
    c.shape(egg, C.brown, { alpha: 0.6, base: 0.36 });
    // 敲出來的裂紋
    const cracks: Pt[][] = [
      [[-30, -46], [-14, -30], [-22, -12], [-4, 2], [-14, 22], [2, 38], [-6, 60]],
      [[-22, -12], [-40, -4], [-50, 8]], [[-4, 2], [18, -6], [28, -26], [16, -40], [20, -56]],
      [[18, -6], [36, 6], [51, 0]], [[36, 6], [28, 26], [40, 42]], [[-14, 22], [-34, 28], [-42, 40]],
      [[28, 26], [2, 38]], [[-14, -30], [2, -38], [16, -40]],
    ];
    for (const k of cracks) c.line(k, 4.4, '#5d3216');
    c.line(oval(0, -2, 40, 52, 3.5, 4.1), 5, PAPER);
  },

  rice(c) {
    bowl(c, 0, 70, 54, C.red, null, () => {
      const heap = flow([[-60, 0], [-46, -26], [-18, -44], [16, -46], [46, -28], [60, 0], [30, 14], [-30, 14]], true);
      c.blank(heap);
      c.line(heap);
      for (const [x, y] of [[-46, -8], [-52, -2], [48, -10], [52, 0], [-36, 4], [40, 4]] as const) c.line([[x - 3, y], [x + 4, y - 2]], 4, C.grey);
      c.shape(flow([[-34, -30], [-14, -46], [14, -48], [38, -30], [32, -12], [16, -14], [6, 0], [-8, -10], [-22, 0], [-30, -14]], true), C.brown, { alpha: 0.95, base: 0.72, width: 4.4 });
      for (const [x, y] of [[-18, -30], [0, -36], [18, -28], [-4, -20], [24, -20]] as const) c.line([[x - 6, y + 2], [x + 5, y - 2]], 6, '#5d3216');
      c.line(flow([[-2, -46], [10, -52], [20, -48]]), 6, C.green);
    });
    c.line(oval(0, 22, 50, 14, 0.5, 2.64), 4.4, C.red);
  },

  chicken(c) {
    // 竹籤
    c.line([[-6, -20], [-30, -88]], 5.5, C.brown);
    c.line([[14, -20], [40, -82]], 5.5, C.brown);
    const lumps: [number, number, number][] = [[-32, -28, 21], [32, -30, 21], [0, -44, 23], [-14, -20, 20], [18, -16, 20]];
    for (const [x, y, r] of lumps) {
      const rough = Array.from({ length: 9 }, (_, i): Pt => {
        const a = (i / 9) * TAU + x;
        const q = r * (i % 2 ? 1.08 : 0.9);
        return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.92];
      });
      c.shape(flow(rough, true), C.brown, { alpha: 0.8, base: 0.5 });
      c.dot(x - 5, y + 2, 2.6, '#5d3216');
      c.dot(x + 6, y - 5, 2.6, '#5d3216');
    }
    c.line(flow([[-8, -62], [2, -56], [0, -46]]), 7, C.green);
    // 紙袋
    const bag: Pt[] = [[-48, -10], [-34, -16], [-20, -8], [-6, -15], [8, -8], [22, -15], [36, -8], [48, -12], [38, 66], [-38, 66]];
    c.blank(bag);
    for (const [a, b] of [[-32, -25], [-9, -7], [14, 11], [37, 30]] as const) c.fill([[a - 5, -10], [a + 5, -10], [b + 4, 65], [b - 4, 65]], C.red, 0.9, 0.55, -1.4);
    c.line([...bag, bag[0]]);
  },

  water(c) {
    const cup: Pt[] = [[-34, -50], [34, -50], [25, 56], [-25, 56]];
    c.blank(cup);
    c.fill([[-31, -20], [31, -20], [25, 55], [-25, 55]], C.blue, 0.5, 0.2);
    c.line(oval(0, -20, 31, 6), 3.4, C.blue);
    c.line([cup[0], cup[3], cup[2], cup[1]]);
    c.line(oval(0, -50, 34, 7));
    c.line([[-20, -6], [-16, 34]], 5, PAPER);
  },
};

/** weight 調整線的粗細：縮得很小的時候線要粗一點 */
export function drawFood(g: CanvasRenderingContext2D, id: FoodId, weight = 1): void {
  g.save();
  g.scale(1.1, 1.1);
  ART[id](new Crayon(g, id.length * 131 + id.charCodeAt(0), weight / 1.1));
  g.restore();
}

/** 小碟子：每一盤都一樣大，三角板碰到盤緣的先後才會剛好等於內積的大小 */
export function drawPlate(g: CanvasRenderingContext2D, weight = 1): void {
  const rim = oval(0, 0, 97);
  g.fillStyle = PAPER;
  g.beginPath();
  rim.forEach((p) => g.lineTo(...p));
  g.fill();
  brush(g, rim, 'ink', { color: '#7f9cc4', width: 3.4 * weight, wobble: 1.6, taper: 0.2, seed: 5 });
  brush(g, oval(0, 0, 84, 84, 0.4, 0.4 + TAU), 'ink', { color: '#c3d2e8', width: 2.6 * weight, wobble: 1.6, taper: 0.2, seed: 9 });
}
