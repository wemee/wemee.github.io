import { describe, expect, it } from 'vitest';
import { readStroke, type Point } from './gesture';

const circle = (r: number, turns: number, n = 30, squash = 1): Point[] => Array.from({ length: n + 1 }, (_, i) => [200 + Math.cos((i / n) * turns * Math.PI * 2) * r, 200 + Math.sin((i / n) * turns * Math.PI * 2) * r * squash]);

describe('看懂朱筆', () => {
  it('畫一圈是圈，方向、扁一點、沒收好都算', () => {
    expect(readStroke(circle(50, 1), 40).shape).toBe('circle');
    expect(readStroke(circle(50, -1), 40).shape).toBe('circle');
    expect(readStroke(circle(60, 1, 30, 0.45), 40).shape).toBe('circle');
    expect(readStroke(circle(50, 0.85), 40).shape).toBe('circle');
    expect(readStroke(circle(50, 1.4), 40).shape).toBe('circle');
  });

  it('圈的中心就是圈住的地方', () => {
    const m = readStroke(circle(50, 1), 40);
    expect(m.x).toBeCloseTo(200, 0);
    expect(m.y).toBeCloseTo(200, 0);
  });

  it('直的、歪的、抖的、半圓的一筆都是線', () => {
    const line = (n: number, f: (t: number) => Point): Point[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
    expect(readStroke(line(10, (t) => [t * 120, 0]), 40).shape).toBe('line');
    expect(readStroke(line(40, (t) => [t * 120, Math.sin(t * 40) * 3]), 40).shape).toBe('line');
    expect(readStroke(line(20, (t) => [t * 160, Math.sin(t * Math.PI) * 40]), 40).shape).toBe('line');
    expect(readStroke(circle(60, 0.5), 40).shape).toBe('line');
  });

  it('點一下或手抖不算一筆', () => {
    expect(readStroke([[10, 10]], 40).shape).toBe('dot');
    expect(readStroke([[10, 10], [13, 12], [11, 9], [14, 10]], 40).shape).toBe('dot');
  });
});
