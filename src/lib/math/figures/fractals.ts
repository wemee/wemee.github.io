/** 五件碎形的小圖。規則和筆觸都從那一課自己的檔案拿，這裡只挑看哪裡、怎麼動 */
import { edgeFade, ember, measure, tint } from '../julia/burn';
import { DUST, Fire } from '../julia/fire';
import { cardioid } from '../julia/plane';
import { Cloud, spot, type Corner, facesOf } from '../chaos/chaos';
import { dots, grainOf, TRIANGLE } from '../chaos/draw';
import { drawFaces, drawRolling } from '../chaos/die';
import { decode } from '../coastline/codec';
import { OUTLINE } from '../coastline/outline.data';
import { ringOf, walk } from '../coastline/walk';
import { apply, cornersOf, pullTip, tipOf } from '../fern/ifs';
import { Ink } from '../fern/ink';
import { FERN } from '../fern/plants';
import { trace } from '../fractal/draw';
import { grow } from '../fractal/rule';
import { PENS, type Pt } from '../paper/pen';
import type { Plot } from '../paper/plot';
import { lcg, rot } from './maths';
import type { Figure } from './types';

const dprOf = (p: Plot): number => p.g.getTransform().a || 1;

/* ---------------- 一筆碎形 ---------------- */

const EDGE = 0.5 / Math.sqrt(3);
/** 只抓著一個尖角，整片雪花跟著長、跟著歪 */
const fractal: Figure = {
  view: { x: [-1.02, 1.02], y: [-0.63, 0.67] },
  seconds: 5,
  rest: (k) => [0.05 * Math.sin(k * 5), EDGE + 0.12 + 0.19 * k],
  draw(p, _k, at) {
    p.grid('square');
    // 每一段都要比底線短，不然會越換越大。畫在三角形裡面也行，只是圖會往內縮
    const tip: Pt = [Math.min(Math.max(at[0], -0.2), 0.2), Math.min(Math.max(at[1], EDGE - 0.12), EDGE + 0.36)];
    const rule: Pt[] = [[-0.5, EDGE], [-1 / 6, EDGE], tip, [1 / 6, EDGE], [0.5, EDGE]];
    const sides = [0, 1, 2].map((i) => grow(rule.map((v) => rot(v, (-2 * Math.PI * i) / 3)), { times: 5, tiny: 1.6 / p.ux }));
    const { g } = p;
    g.save();
    g.globalAlpha = 0.2;
    g.fillStyle = PENS.print.color;
    g.beginPath();
    for (const line of sides) for (let i = 0; i < line.length; i += 2) g.lineTo(...p.px([line[i], line[i + 1]]));
    g.fill();
    g.restore();
    trace(p, sides, { width: 1.3 });
    p.poly(rule, { pen: 'red', close: false, width: 2.6, seed: 3 });
    p.dot(tip, { pen: 'red', r: 5 });
  },
};

/* ---------------- 骰子畫三角形 ---------------- */

const ROLLS = 1800;
const START = [0.2, 0.45, 0.35, 0] as const;
const walked = (() => {
  const roll = lcg(11);
  const faces = Array.from({ length: ROLLS }, () => 1 + Math.floor(roll() * 6));
  const cloud = new Cloud(START, ROLLS);
  const corners: Corner[] = faces.map((f) => Math.floor((f - 1) / 2));
  corners.forEach((c) => cloud.step(c));
  return { faces, cloud };
})();
/** 頭幾下一步一步看，後面越擲越快，三角形自己浮出來 */
const chaos: Figure = {
  view: { x: [-8.4, 8.4], y: [-1.3, 9.5] },
  seconds: 9,
  loop: 'again',
  draw(p, k) {
    p.grid('dots');
    const { faces, cloud } = walked;
    const run = 5 * k + (ROLLS - 6) * k ** 4;
    const n = Math.min(Math.floor(run) + 1, ROLLS);
    const { g } = p;
    // dots() 照 cloud.point 畫，這裡只要前 n 點
    dots(g, p, cloud, TRIANGLE, 0, n - 1, grainOf(n, p.ux * 10));
    const now = spot(cloud.point(n - 1), TRIANGLE);
    const before = n > 1 ? spot(cloud.point(n - 2), TRIANGLE) : spot(START, TRIANGLE);
    const hop = n < 12 ? Math.min((run % 1) * 1.6, 1) : 1;
    const corner = Math.floor((faces[n - 1] - 1) / 2);
    if (n < 12) p.line(before, TRIANGLE[corner], { pen: 'pencil', dash: [4, 5], width: 1.2, seed: 5 });
    const size = p.w < 220 ? 9 : 14;
    TRIANGLE.forEach((c, i) => {
      const [x, y] = p.px(c);
      p.dot(c, { r: 4, seed: 9 + i });
      drawFaces(g, facesOf(i, 3), x + (i === 1 ? -1 : 1) * (size * 1.9 + 4), y, size, { lit: i === corner });
    });
    p.dot([before[0] + (now[0] - before[0]) * hop, before[1] + (now[1] - before[1]) * hop], { pen: 'red', r: 5 });
    const spin = n < 12 ? (1 - hop) * 5 : n < ROLLS ? (run * 2.4) % 6.3 : 0;
    drawRolling(g, { face: faces[n - 1], spin, axis: n % 7, lift: Math.min(spin, 1) * 0.25 }, ...p.px([5.4, 6.4]), 2.1 * p.ux);
  },
};

/* ---------------- 四個框一株蕨 ---------------- */

const BIG = FERN.maps[1];
const ROOT = apply(BIG, FERN.root);
const TIP = apply(BIG, tipOf(FERN));
let ink: Ink | null = null;
/** 拉大框的角，每一片葉子都跟著捲 */
const fern: Figure = {
  view: { x: [-8.2, 8.2], y: [-0.5, 10.6] },
  seconds: 6,
  rest: (k) => {
    const [x, y] = rot([TIP[0] - ROOT[0], TIP[1] - ROOT[1]], 0.05 - 0.14 * k);
    return [x + ROOT[0], y + ROOT[1]];
  },
  draw(p, _k, at) {
    p.grid('square');
    const big = pullTip(BIG, FERN, at);
    const maps = [FERN.maps[0], big, FERN.maps[2], FERN.maps[3]];
    ink ??= new Ink();
    const dpr = Math.min(dprOf(p), 2);
    ink.size(Math.round(p.w * dpr), Math.round(p.h * dpr));
    ink.colors(FERN.colors);
    ink.begin(maps, { scale: p.ux * dpr, ox: p.ox * dpr, oy: p.oy * dpr });
    ink.spray(p.w < 220 ? 24000 : 60000);
    ink.paint(p.g, 1 / dpr);
    p.poly(cornersOf(big, FERN.box), { pen: 'red', width: 1.8, seed: 4 });
    p.dot(apply(big, tipOf(FERN)), { pen: 'red', r: 5 });
  },
};

/* ---------------- 海岸線有多長 ---------------- */

const shore = decode(OUTLINE).map(([x, y]): Pt => [x / 20, y / 20]);
const coast = ringOf(shore);
const walks = [64, 32, 16].map((ruler) => walk(coast, ruler));
/** 尺剪短一半，再走一圈，數字又變大 */
const coastline: Figure = {
  view: { x: [-215, 385], y: [-376, 34] },
  seconds: 7,
  loop: 'again',
  draw(p, k) {
    p.grid('square', undefined, 20);
    const at = Math.min(k * walks.length, walks.length - 1e-6);
    const turn = Math.floor(at);
    const gone = Math.min((at - turn) * 1.7, 1);
    const { feet, ruler } = walks[turn];
    const small = p.w < 220;
    p.poly(shore, { fill: PENS.print.color, stroke: false, seed: 2 });
    trace(p, [Float64Array.from([...shore, shore[0]].flat())], { width: 1.1 });
    const steps = gone * feet.length;
    const path = [...feet, feet[0]].slice(0, Math.floor(steps) + 1);
    const next = [...feet, feet[0]][path.length];
    if (next) {
      const [last, part] = [path[path.length - 1], steps % 1];
      path.push([last[0] + (next[0] - last[0]) * part, last[1] + (next[1] - last[1]) * part]);
    }
    p.poly(path, { pen: 'red', close: false, width: small ? 1.8 : 2.4, seed: 5 });
    p.dot(path[path.length - 1], { pen: 'red', r: small ? 3 : 4 });
    const [x, size] = [215, small ? 25 : 50];
    const total = (i: number) => String(Math.round(walks[i].total));
    if (turn > 0) {
      p.text(total(turn - 1), [x, -40], { pen: 'pencil', size: size * 0.5, align: 'center' });
      p.line([x - 62, -46], [x + 62, -32], { pen: 'red', width: 2, seed: 7 });
    }
    if (gone > 0.96) p.text(total(turn), [x, -128], { pen: 'red', size, align: 'center' });
    p.text('公里', [x, -206], { size: size * 0.42, align: 'center' });
    // 這把尺有多長，照地圖的比例畫
    p.line([x - ruler, -290], [x + ruler, -290], { width: small ? 4 : 7, taper: 0, seed: 8 });
    p.text(`尺 ${ruler} 公里`, [x, -336], { pen: 'pencil', size: size * 0.38, align: 'center' });
  },
};

/* ---------------- 一張圖的地圖 ---------------- */

/** 主心形的邊緣，描在角落當地圖 */
const HEART = Array.from({ length: 61 }, (_, i): Pt => {
  const c = cardioid((i / 60) * 2 * Math.PI);
  return [c.x, c.y];
});
let burnt: { key: string; tile: HTMLCanvasElement } | null = null;
/** 火柴走出那顆心，旁邊的圖就裂開、冷成灰 */
const julia: Figure = {
  view: { x: [-2.05, 2.05], y: [-1.28, 1.28] },
  seconds: 8,
  draw(p, k) {
    // 前六成還在黑色裡，後面走出去：先裂開，再冷掉
    const out = Math.min(Math.max((k - 0.6) / 0.4, 0), 1);
    const c = cardioid(2 * Math.PI * (0.292 + 0.012 * k), 0.8 + 0.2 * Math.min(k / 0.6, 1) + 0.062 * out);
    const fire = new Fire(c);
    fire.settle();
    if (fire.broken) {
      fire.k = out > 0.9 ? DUST : -0.5 + 9 * out;
      fire.mood.ash = Math.min(Math.max((out - 0.55) / 0.45, 0), 1) * 0.85;
      fire.mood.heat = 1.1 - fire.mood.ash * 0.75;
    }
    // 每一格都要跑 z² + c，畫小一點再放大；動不到一格就不重算
    const w = Math.round(Math.min(p.w * 0.6, 170));
    const h = Math.round((w * p.h) / p.w);
    const key = `${w} ${h} ${k.toFixed(2)}`;
    if (burnt?.key !== key) {
      const tile = burnt?.tile ?? document.createElement('canvas');
      if (tile.width !== w || tile.height !== h) [tile.width, tile.height] = [w, h];
      burnt = { key, tile };
      const g = tile.getContext('2d')!;
      const image = g.createImageData(w, h);
      const high = 2.8;
      const sheet = { ...fire.sheet(high, h), limit: 70 };
      const pixel = high / h;
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          // 圖擺在右邊一點，左下角留給地圖
          const mark = measure((i + 0.5 - w * 0.58) * pixel, (h / 2 - j - 0.5) * pixel, sheet, pixel);
          const [r, gr, b, a] = tint(mark, fire.mood, ember((i * p.w) / w, (j * p.w) / w, k * 9), h);
          const q = (j * w + i) * 4;
          image.data[q] = (r / a) * 255 || 0;
          image.data[q + 1] = (gr / a) * 255 || 0;
          image.data[q + 2] = (b / a) * 255 || 0;
          image.data[q + 3] = a * edgeFade((Math.min(i, j, w - i, h - j) / h) * 260) * 255;
        }
      }
      g.putImageData(image, 0, 0);
    }
    p.g.drawImage(burnt.tile, 0, 0, p.w, p.h);
    const map = ([x, y]: Pt): Pt => [x * 0.6 - 1.2, y * 0.6 - 0.74];
    p.curve(HEART.map(map), { width: 1.8, wobble: 0.3, seed: 4 });
    p.circle(map([-1, 0]), 0.6 / 4, { width: 1.8, wobble: 0.3, seed: 6 });
    p.dot(map([c.x, c.y]), { pen: 'red', r: 4.5 });
  },
};

export const fractals: Record<string, Figure> = { fractal, 'chaos-game': chaos, fern, coastline, julia };
