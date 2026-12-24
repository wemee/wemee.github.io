import { describe, expect, it } from 'vitest';
import type { Pt } from '../../paper/pen';
import { Plot } from '../../paper/plot';
import { best, dot3, see, THREE, UP, type Camera, type Rod, type Vec3 } from './projectionFit';
import { legs, part } from './projectionFitDraw';
import { chartBlocks, cornersOf, edgesNow, fitView, frame, freshKeep, handleArc, handleBlocks, list, middle, room, shadowOf, SHORT, spaceWords, TINY, type Keep } from './projectionSpace';
import { around, NEVER, overlap, type Box } from './spots';

/** 右邊那張平面會遇到的紙：桌機、小筆電、手機。留白照 projectionFitMount.ts */
const PAPERS = [
  { name: '桌機', w: 1280, h: 747, covered: 371 },
  { name: '小筆電', w: 1024, h: 600, covered: 320 },
  { name: '手機', w: 390, h: 472, covered: 0 },
  { name: '窄手機', w: 360, h: 400, covered: 0 },
].map(({ name, w, h, covered }) => {
  const p = new Plot({} as CanvasRenderingContext2D);
  const { view, home } = fitView(w, h, 1);
  p.covered = covered;
  p.fit(w, h, view, w < 600 ? { top: 78, right: 14, bottom: 14, left: 14 } : { top: 86, right: 26 + covered, bottom: 30, left: 30 });
  const button: Box = w < 600 ? [w - 157, 5, w - 5, 59] : [w - covered - 165, h - 64, w - covered - 13, h - 10];
  return { name, p, home, button };
});
/** 平常看的角度、幾乎貼著平面看、從上面看、轉到另一邊 */
const TURNS = [[0.25, 0.36], [0.25, 0.06], [-0.4, 0.92], [-1.2, 0.5]] as const;

const dotsAt = (ys: readonly number[]): Pt[] => ys.map((y, i) => [i + 1, y]);
const rest = (dots: readonly Pt[]): Rod => ({ x: SHORT, y: best(dots, SHORT), v: [0, 0] });

type Sheet = (typeof PAPERS)[number];
function aim({ p, home }: Sheet, [yaw, tip]: readonly [number, number], dots: Pt[]) {
  const flat: Camera = { yaw, tip, ...home };
  const cam: Camera = { ...flat, ...frame(p, home, flat, dots) };
  return { cam, at: (q: Vec3) => p.px(see(cam, q)) };
}
function layout(paper: Sheet, turn: readonly [number, number], dots: Pt[], keep: Keep = freshKeep()) {
  const { p, button } = paper;
  const { cam, at } = aim(paper, turn, dots);
  const rod = rest(dots);
  const path = legs(dots, rod);
  const edges = edgesNow(dots, rod);
  const taken = [{ box: button, cost: NEVER }, ...chartBlocks(p, dots, rod), ...handleBlocks(p, cam, edges)];
  const scene = { y: at(path[3]), q: at(path[0]), legs: path.slice(1).map((q, i) => [at(path[i]), at(q)] as const), text: [list(path[3]), list(path[0])] as const, grab: 15, taken };
  return { cam, scene, words: spaceWords(p, scene, keep) };
}
/** test:sim 每 0.5 一格全部走一遍（labels.sim.test.ts），平常挑幾個高度 */
const HEIGHTS = process.env.SIM ? Array.from({ length: 12 }, (_, i) => i * 0.5).concat(5.9) : [0, 1, 3, 4.3, 5.9];
const poses = HEIGHTS.flatMap((a) => HEIGHTS.flatMap((b) => HEIGHTS.map((c) => dotsAt([a, b, c]))));

describe('右邊那張平面：三個點怎麼拖都看得懂', () => {
  for (const paper of PAPERS) {
    const { name, p, home, button } = paper;

    it(`${name}：兩組座標、①②③、兩個點互相不壓，也不出紙`, () => {
      const hits: string[] = [];
      for (const [n, turn] of TURNS.entries())
        for (const dots of n ? poses.filter((_, i) => i % 7 === 0) : poses) {
          const { scene, words } = layout(paper, turn, dots);
          const texts = [words.y, words.q, ...words.legs.flatMap((l) => l ?? [])].map((s) => s.box);
          const must = [button, around(scene.y, 8), around(scene.q, 14), ...texts];
          const bad = texts.some((t, i) => t[0] < 4 || t[1] < 4 || t[2] > p.w - p.covered - 4 || t[3] > p.h - 4 || must.some((m, j) => j !== i + 3 && overlap(t, m) > 0));
          // 看得到的橡皮筋都要有號碼
          const lost = scene.legs.some(([a, b], i) => !words.legs[i] && Math.hypot(a[0] - b[0], a[1] - b[1]) > 24);
          if (bad || lost) hits.push(`${list(dots.map((d) => d[1]) as unknown as Vec3)} 角度 ${turn}${lost ? ' 少了圈號' : ''}`);
        }
      expect(hits).toEqual([]);
    });

    it(`${name}：懸空的點、整張平面、把手都在紙上`, () => {
      const hits: string[] = [];
      for (const turn of TURNS)
        for (const dots of poses) {
          const { at } = aim(paper, turn, dots);
          const edges = edgesNow(dots, rest(dots));
          const [left, top, right, bottom] = room(p, dots);
          const pin = dots.map((d) => d[1]) as unknown as Vec3;
          for (const [x, y] of [pin, ...cornersOf(edges), ...handleArc(edges, 4)].map(at)) if (x < left - 0.1 || y < top - 0.1 || x > right + 0.1 || y > bottom + 0.1) hits.push(`${list(pin)} 角度 ${turn}`);
          const [m, k] = middle(rest(dots));
          if (m < edges[0] || m > edges[1] || k < edges[2] || k > edges[3]) hits.push(`${list(pin)} 的影子在平面外面`);
        }
      expect([...new Set(hits)]).toEqual([]);
    });

    it(`${name}：開場那組 (1, 5, 3) 不用挪也不用縮，三個圈號都在`, () => {
      const { cam, words } = layout(paper, TURNS[0], [...THREE]);
      expect(cam.scale).toBeGreaterThan(home.scale * 0.9);
      if (name === '桌機' || name === '手機') expect(cam).toMatchObject({ scale: home.scale });
      expect(words.legs.every(Boolean)).toBe(true);
    });

    it(`${name}：中間那個點從上拖到下，座標只在穿過平面的時候對調，不會來回跳`, () => {
      for (const [a, c] of [[1, 3], [3, 3], [5, 1]]) {
        const keep = freshKeep();
        let jumps = 0;
        for (let i = 0; i <= 59; i++) {
          const was = { ...keep };
          const { words } = layout(paper, TURNS[0], dotsAt([a, 5.9 - i / 10, c]), keep);
          Object.assign(keep, { y: words.y.pick, q: words.q.pick, legs: words.legs.map((l) => l?.pick ?? -1) });
          if (i && (was.y !== keep.y || was.q !== keep.q)) jumps++;
        }
        expect(jumps, `${a}, ?, ${c}`).toBeLessThanOrEqual(5);
      }
    });
  }

  it('穿過平面的線切成上下兩段，接起來還是原來那條', () => {
    const [a, b]: Vec3[] = [[3, 4, 3], [3, 1, 3]];
    const [up, down] = [part(a, b, 1)!, part(a, b, -1)!];
    expect(up[0]).toEqual(a);
    expect(down[1]).toEqual(b);
    expect(dot3(up[1], UP)).toBeCloseTo(0, 10);
    expect(up[1]).toEqual(down[0]);
    expect(part(a, [3, 5, 3], -1)).toBeNull();
    expect(part([3, 1, 3], [2, 1, 3], 1)).toBeNull();
    // 停穩的時候，三條一定都在懸空那個點的同一邊
    for (const dots of poses) {
      const side = Math.sign(dot3(dots.map((d) => d[1]) as unknown as Vec3, UP));
      const path = legs(dots, rest(dots));
      for (const q of path.slice(1)) expect(dot3(q, UP) * side).toBeGreaterThanOrEqual(-1e-9);
    }
    expect(TINY).toBeGreaterThan(0);
    expect(shadowOf(THREE, rest(THREE)).map((v) => +v.toFixed(9))).toEqual([2, 3, 4]);
  });
});
