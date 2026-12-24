/**
 * ReLU 網路其實是一張摺過的紙：每個神經元在平面上劃一條線，線的一邊歸零、一邊照舊，
 * 所以切出來的每一小塊上，輸出都是一個平的 a·x + b·y + c。這裡把那些小塊一塊不差地切出來。
 * 回傳的順序是從遠到近（far 指的方向最遠），照著畫就不會前後疊錯。
 */
import type { Mlp } from './mlp';

export type Plane = [a: number, b: number, c: number];
export interface Facet {
  /** 平面上的多邊形，x、y 交錯 */
  poly: number[];
  plane: Plane;
}

export const height = ([a, b, c]: Plane, x: number, y: number) => a * x + b * y + c;

/** 沿著 plane = 0 切成兩半，回傳 [正的那邊, 負的那邊] */
export function cut(poly: number[], plane: Plane): [number[], number[]] {
  const up: number[] = [];
  const down: number[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i += 2) {
    const [x, y, X, Y] = [poly[i], poly[i + 1], poly[(i + 2) % n], poly[(i + 3) % n]];
    const [d, D] = [height(plane, x, y), height(plane, X, Y)];
    if (d >= 0) up.push(x, y);
    if (d <= 0) down.push(x, y);
    if ((d > 0 && D < 0) || (d < 0 && D > 0)) {
      const t = d / (d - D);
      const [u, v] = [x + (X - x) * t, y + (Y - y) * t];
      up.push(u, v);
      down.push(u, v);
    }
  }
  return [up, down];
}

export const area = (poly: number[]): number => {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 2) {
    const [X, Y] = [poly[(i + 2) % poly.length], poly[(i + 3) % poly.length]];
    sum += poly[i] * Y - X * poly[i + 1];
  }
  return Math.abs(sum) / 2;
};

/** 只看兩類分數的差（第 1 類減第 0 類）。far 是「往遠處」在平面上的方向 */
export function facets(net: Mlp, rect: number[], far: readonly [number, number] = [0, 1]): Facet[] {
  const out: Facet[] = [];
  const last = net.W.length - 1;
  const crumb = area(rect) * 1e-7;

  const layer = (poly: number[], l: number, into: Plane[]) => {
    const width = net.sizes[l + 1];
    const planes: Plane[] = Array.from({ length: width }, (_, j) => {
      const p: Plane = [0, 0, net.B[l][j]];
      into.forEach((q, i) => {
        const w = net.W[l][j * into.length + i];
        for (let k = 0; k < 3; k++) p[k] += w * q[k];
      });
      return p;
    });
    if (l === last) {
      const [q, p] = planes;
      return void out.push({ poly, plane: [p[0] - q[0], p[1] - q[1], p[2] - q[2]] });
    }
    if (net.relu[l]) fold(poly, l, planes, 0);
    else layer(poly, l + 1, planes);
  };

  const fold = (poly: number[], l: number, planes: Plane[], j: number) => {
    if (j === planes.length) return layer(poly, l + 1, planes);
    const p = planes[j];
    const [up, down] = cut(poly, p);
    const sides: [number[], Plane[]][] = [
      [up, planes],
      [down, planes.map((q, i) => (i === j ? [0, 0, 0] : q))],
    ];
    if (p[0] * far[0] + p[1] * far[1] < 0) sides.reverse();
    for (const [piece, next] of sides) if (piece.length > 4 && area(piece) > crumb) fold(piece, l, next, j + 1);
  };

  layer(rect, 0, [
    [1, 0, 0],
    [0, 1, 0],
  ]);
  return out;
}
