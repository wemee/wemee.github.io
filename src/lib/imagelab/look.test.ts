import { describe, expect, it } from 'vitest';
import { damage, type Pixels } from './look';

const SIZE = 128;
/** 一格一格畫：給座標，回傳 [r, g, b, a] */
function draw(at: (x: number, y: number) => number[]): Pixels {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data.set(at(x, y), (y * SIZE + x) * 4);
  return { data, width: SIZE, height: SIZE };
}
/** 固定的假雜訊，-1～1 */
const noise = (x: number, y: number) => Math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1;
const photo = (x: number, y: number) => [120 + 60 * Math.sin(x / 9), 110 + 50 * Math.cos(y / 7), 90 + 30 * Math.sin((x + y) / 5)];

describe('看不看得出差別', () => {
  it('邊緣羽化：幾乎全透明的像素顏色亂掉，看不見，不算糊', () => {
    // 左邊實心，中間一條羽化，右邊只剩一點點不透明度
    const alpha = (x: number) => (x < 40 ? 255 : Math.max(3, 255 - (x - 40) * 12));
    const before = draw((x, y) => [...photo(x, y), alpha(x)]);
    const after = draw((x, y) => [...photo(x, y).map((v) => v + (alpha(x) < 12 ? noise(x, y) * 90 : 0)), alpha(x)]);
    expect(damage(before, after)).toBeLessThan(1);
    // 同樣的顏色差，圖是實心的就看得到
    const solid = (p: Pixels): Pixels => ({ ...p, data: p.data.map((v, i) => (i % 4 === 3 ? 255 : v)) });
    expect(damage(solid(before), solid(after))).toBeGreaterThan(1);
  });

  it('透明底的白字、黑字糊掉了都要抓到', () => {
    for (const ink of [255, 0]) {
      const stroke = (x: number, y: number) => (x % 16 < 5 && y % 32 < 24 ? 255 : 0);
      const before = draw((x, y) => [ink, ink, ink, stroke(x, y)]);
      const after = draw((x, y) => [ink, ink, ink, (stroke(x - 3, y) + stroke(x, y) + stroke(x + 3, y)) / 3]);
      expect(damage(before, after)).toBeGreaterThan(1);
    }
  });

  it('一模一樣就是 0，有沒有透明都一樣', () => {
    const clear = draw((x, y) => [...photo(x, y), (x * 2) % 256]);
    expect(damage(clear, clear)).toBeCloseTo(0, 5);
  });
});
