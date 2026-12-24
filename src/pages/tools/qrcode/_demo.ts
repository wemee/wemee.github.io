import type { Point } from './_scene';

/**
 * 沒人動手時，筆自己畫的那一筆。
 * 要剛好讓 M 掛掉、H 還活著，而且不碰到三個角；qrcode.test.ts 有守著，改路線要重跑。
 */
const CORNERS: [number, number][] = [
  [0.33, 0.45], [0.8, 0.385], [0.4, 0.52], [0.86, 0.475], [0.52, 0.595], [0.68, 0.582],
];

export const DEMO: Point[] = CORNERS.slice(1).flatMap(([x, y], i) => {
  const [fromX, fromY] = CORNERS[i];
  // 折返的地方慢一點，像手在畫
  return Array.from({ length: 26 }, (_, k) => {
    const t = (1 - Math.cos((Math.PI * k) / 26)) / 2;
    return { x: fromX + (x - fromX) * t, y: fromY + (y - fromY) * t + Math.sin(t * Math.PI) * 0.008 };
  });
});
