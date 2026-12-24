import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fixture from './unet.fixture.json';
import { buildUNet, PIXELS, timeOf } from './unet';

const bytes = readFileSync('public/lab/diffusion/from-scratch/unet.bin');
const net = buildUNet(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
const x = Float32Array.from({ length: PIXELS }, (_, i) => Math.sin(i * 0.37) + Math.cos(i * 0.11));

describe('瀏覽器裡的 U-Net', () => {
  it.each(fixture.cases)('t = $t、數字 $digit：跟 PyTorch 算的一樣', ({ t, ab, digit, eps }) => {
    expect(timeOf(ab)).toBe(t);
    const mine = net.predict(x, ab, digit);
    eps.forEach((v, k) => expect(mine[k * 37]).toBeCloseTo(v, 3));
  });

  it('參數量跟課文寫的一樣', () => {
    expect(net.params).toBe(115873);
    expect(bytes.length).toBeLessThan(150 * 1024);
  });
});
