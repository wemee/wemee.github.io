/**
 * 石像的頭：手工擺的頂點，三角化之後就是鑿出來的面。
 * 座標沿用臉部骨架的 400×480（y 往下），z 是凸出牆面的高度，同一個單位。
 * 眼、眉、嘴不在這裡，它們每幀由骨架參數在 shader 裡疊上去。
 */

/** 右半邊（x 是離中線的距離）。中線上的點 x=0，不鏡射 */
const HALF: [number, number, number][] = [
  // 輪廓，和舊版的 HEAD_PATH 同一條
  [0, 65, 30], [46, 72.8, 28], [92, 96, 26], [96.5, 150, 26], [100, 200, 27], [104, 250, 28], [103, 300, 28], [97, 348.5, 26], [85, 390, 24], [68, 420, 22], [34, 439.5, 22], [0, 446, 24],
  // 額頭
  [0, 96, 60], [40, 101, 57], [74, 116, 44], [0, 132, 74], [44, 134, 70], [82, 146, 50],
  // 眉骨：往前壓出一道屋簷
  [0, 160, 82], [26, 164, 90], [58, 162, 86], [88, 172, 60],
  // 眼窩
  [30, 194, 56], [56, 190, 54], [86, 200, 44], [32, 224, 48], [58, 222, 50], [88, 226, 42], [36, 250, 50], [62, 254, 56], [92, 256, 42],
  // 鼻子：山根到鼻頭一路變寬
  [0, 186, 78], [11, 190, 76], [0, 214, 88], [12, 216, 80], [0, 254, 108], [15, 258, 96], [0, 292, 126], [17, 292, 112], [27, 300, 96], [0, 312, 118], [22, 316, 90], [0, 324, 74],
  [23, 206, 54], [26, 246, 56], [33, 284, 60], [37, 310, 62],
  // 顴骨與法令紋
  [66, 284, 72], [92, 296, 46], [48, 314, 62], [78, 326, 64], [60, 344, 58],
  // 人中、嘴的底、下巴
  [16, 334, 74], [40, 338, 68], [0, 346, 76], [0, 362, 74], [34, 362, 68], [64, 366, 52], [86, 352, 40], [0, 386, 62], [34, 386, 58], [62, 394, 46],
  [0, 408, 80], [30, 408, 74], [54, 412, 52], [0, 430, 62], [26, 429, 54],
];

export interface HeadMesh {
  /** 每個頂點 x, y, z, 這一面的色差 */
  data: Float32Array;
  count: number;
}

export function headMesh(): HeadMesh {
  // 固定的亂數：每次來都是同一尊
  let seed = 97;
  const wobble = (amount: number) => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647 - 0.5) * 2 * amount;
  };
  const points: [number, number, number][] = [];
  HALF.forEach(([x, y, z], i) => {
    // 手工鑿的不會完全對稱；輪廓不動，才認得出是同一張臉
    const soft = i < 12 ? 0 : 1;
    points.push([200 + x, y + wobble(1.6) * soft, z + wobble(2.2) * soft]);
    if (x) points.push([200 - x, y + wobble(1.6) * soft, z + wobble(2.2) * soft]);
  });

  const triangles = triangulate(points);
  const data = new Float32Array(triangles.length * 4);
  triangles.forEach((index, i) => {
    if (i % 3 === 0) wobble(1);
    const tone = 0.5 + (((Math.floor(i / 3) * 7919) % 97) / 97 - 0.5) * 0.5;
    data.set([...points[index], tone], i * 4);
  });
  return { data, count: triangles.length };
}

/** Delaunay 三角化（Bowyer–Watson）。七十幾個點，載入時算一次就好 */
export function triangulate(points: readonly (readonly number[])[]): number[] {
  const n = points.length;
  const p = [...points, [-5000, -5000], [5000, -5000], [0, 9000]];
  let triangles = [[n, n + 1, n + 2]];
  for (let i = 0; i < n; i++) {
    const [x, y] = p[i];
    const edges = new Map<string, [number, number]>();
    triangles = triangles.filter((t) => {
      const [ax, ay] = p[t[0]], [bx, by] = p[t[1]], [cx, cy] = p[t[2]];
      const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
      const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy;
      const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
      const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
      if ((x - ux) ** 2 + (y - uy) ** 2 >= (ax - ux) ** 2 + (ay - uy) ** 2) return true;
      for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (!edges.delete(key)) edges.set(key, [a, b]);
      }
      return false;
    });
    for (const [a, b] of edges.values()) triangles.push([a, b, i]);
  }
  return triangles.filter((t) => t.every((i) => i < n)).flat();
}
