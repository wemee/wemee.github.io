import { describe, expect, it } from 'vitest';
import type { Pt } from '../../paper/pen';
import { along, apart, BLIND, calm, isTwin, onRuler, project, slide, stretch, TWINS, type Bead } from './projection';
import { best, bill, DOTS, dot3, heightAt, LIFT, onPlane, see, swing, THREE, TILT, unsee, UP, type Rod, type Vec3 } from './projectionFit';

const pins: Pt[] = [[2.55, 4.75], [4, 1], [-3, 2], [1, -2]];
const turns = [0, 0.16, 0.5, -0.4, 1.3];

describe('第一幕：橡皮筋自己找到投影', () => {
  it('從哪裡放手，停下來的地方都是投影，而且 5 秒內停好', () => {
    for (const v of pins)
      for (const t of turns)
        for (const from of [-4, 0, 7]) {
          const b: Bead = { at: from, speed: 0 };
          const foot = along(v, t);
          for (let i = 0; i < 300; i++) slide(b, foot, 1 / 60);
          expect(calm(b, foot)).toBe(true);
          const [x, y] = onRuler(t, b.at);
          const want = project(v, onRuler(t, 1));
          expect(Math.hypot(x - want[0], y - want[1])).toBeLessThan(0.02);
        }
  });

  it('那一點離圖釘最近，剩下的那段和尺垂直', () => {
    for (const v of pins)
      for (const t of turns) {
        const foot = along(v, t);
        for (let s = -6; s <= 6; s += 0.1) expect(stretch(v, t, s)).toBeGreaterThanOrEqual(stretch(v, t, foot) - 1e-12);
        const p = onRuler(t, foot);
        expect((v[0] - p[0]) * Math.cos(t) + (v[1] - p[1]) * Math.sin(t)).toBeCloseTo(0, 10);
        expect(stretch(v, t, foot)).toBeCloseTo(Math.abs(apart(v, t)), 10);
        // 投影兩次和投影一次一樣
        expect(along(p, t)).toBeCloseTo(foot, 10);
      }
  });

  it('第一題的答案在尺上；第三題影子一樣長的圖釘都在同一條垂直線上', () => {
    expect(along(BLIND.pin, BLIND.turn)).toBeGreaterThan(1);
    const t = 0.3;
    const first = onRuler(t, TWINS.shadow, TWINS.height);
    expect(isTwin(first, t, [TWINS.height])).toBe('same');
    expect(isTwin(onRuler(t, TWINS.shadow, -1), t, [TWINS.height])).toBe('ok');
    expect(isTwin(onRuler(t, TWINS.shadow + 0.5, 3), t, [TWINS.height])).toBe('shadow');
  });
});

describe('第二幕：最小平方線是橡皮筋拉出來的', () => {
  const rest = (dots: readonly Pt[], y: [number, number]) => {
    const rod: Rod = { x: [dots[0][0] - 0.7, dots[dots.length - 1][0] + 0.7], y, v: [0, 0] };
    for (let i = 0; i < 60 * 8; i++) swing(dots, rod, 1 / 60);
    return rod;
  };

  it('鉛筆停下來的地方等於封閉解，怎麼再扳總帳都變大', () => {
    for (const dots of [DOTS, THREE])
      for (const from of [[0, 0], [7, -2], [-3, 9]] as [number, number][]) {
        const rod = rest(dots, from);
        const want = best(dots, rod.x);
        expect(rod.y[0]).toBeCloseTo(want[0], 2);
        expect(rod.y[1]).toBeCloseTo(want[1], 2);
        const least = bill(dots, { ...rod, y: want });
        for (const [a, b] of [[0.1, 0], [-0.1, 0], [0, 0.1], [0.1, -0.1], [-0.1, -0.1]]) expect(bill(dots, { ...rod, y: [want[0] + a, want[1] + b] })).toBeGreaterThan(least);
      }
  });

  it('三個點：高度 (1, 5, 3) 的影子是 (2, 3, 4)，總帳 6，差的那段離開平面', () => {
    const rod: Rod = { x: [0, 4], y: best(THREE, [0, 4]), v: [0, 0] };
    const foot = THREE.map(([x]) => heightAt(rod, x));
    expect(foot.map((h) => +h.toFixed(9))).toEqual([2, 3, 4]);
    expect(bill(THREE, rod)).toBeCloseTo(6, 10);
    const gap = THREE.map(([, y], i) => y - foot[i]) as unknown as Vec3;
    expect(dot3(gap, LIFT)).toBeCloseTo(0, 10);
    expect(dot3(gap, TILT)).toBeCloseTo(0, 10);
    expect(Math.abs(dot3(gap, UP))).toBeCloseTo(6, 10);
    expect(onPlane(3, 1)).toEqual([2, 3, 4]);
  });

  it('紙上的位置換回平面上的鉛筆，繞哪個角度看都對得起來', () => {
    for (const yaw of [-0.6, 0.25, 1]) {
      const cam = { yaw, tip: 0.36, at: [7, 2] as Pt, scale: 0.7 };
      for (const [m, k] of [[3, 1], [1.5, -0.4], [4.2, 1.8]]) {
        const [a, b] = unsee(cam, see(cam, onPlane(m, k)));
        expect(a).toBeCloseTo(m, 9);
        expect(b).toBeCloseTo(k, 9);
      }
    }
  });
});
