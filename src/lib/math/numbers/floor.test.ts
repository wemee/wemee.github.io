import { describe, expect, it } from 'vitest';
import { euclid, gcd, lcm } from './arith';
import { floorOf, frameOf, hintSpot, pitchOf, stackOf, stackSize } from './floor';

describe('切地板', () => {
  it('1～30 的每一塊：磚的面積加起來剛好鋪滿，沒有重疊，紅磚的邊長就是最大公因數', () => {
    for (let a = 1; a <= 30; a++)
      for (let b = 1; b <= 30; b++) {
        const f = floorOf(BigInt(a), BigInt(b));
        const seen = new Uint8Array(a * b);
        for (const s of f.strips)
          for (let j = 0; j < s.q; j++) {
            const [x, y] = s.along === 'x' ? [s.x + s.s * j, s.y] : [s.x, s.y + s.s * j];
            for (let u = 0; u < s.s; u++) for (let v = 0; v < s.s; v++) seen[(y + v) * a + x + u]++;
          }
        if (!seen.every((n) => n === 1)) throw new Error(`${a} × ${b} 沒有剛好鋪滿`);
        expect(f.tile).toBe(Number(gcd(BigInt(a), BigInt(b))));
        expect(f.strips[f.strips.length - 1].s).toBe(f.tile);
        expect(f.strips).toHaveLength(euclid(BigInt(a), BigInt(b)).length);
      }
  });
  it('1920 × 1080 用 16 × 9 塊紅磚鋪滿', () => {
    const f = floorOf(1920n, 1080n);
    expect([f.tile, f.across, f.up]).toEqual([120, 16, 9]);
    expect(f.strips.map((s) => [s.label, s.q])).toEqual([['1080', 1], ['840', 1], ['240', 3], ['120', 2]]);
  });
  it('費氏數列那兩塊：34 × 21 切 7 種，再大一號 55 × 34 切 8 種，除了最後每次都只切一塊', () => {
    for (const [a, b, kinds] of [[34n, 21n, 7], [55n, 34n, 8]] as const) {
      const { strips } = floorOf(a, b);
      expect(strips).toHaveLength(kinds);
      expect(strips.map((s) => s.q)).toEqual([...Array(kinds - 1).fill(1), 2]);
    }
  });
  it('幾百位的數也有正常的座標', () => {
    const f = floorOf(10n ** 400n * 3n, 10n ** 400n * 2n + 1n);
    expect(f.exact).toBe(false);
    expect(Math.max(f.w, f.h)).toBe(1000);
    for (const s of f.strips) for (const v of [s.x, s.y, s.s]) expect(Number.isFinite(v)).toBe(true);
  });
});

describe('往外排', () => {
  it('第一次變成正方形的時候，邊長就是最小公倍數', () => {
    for (let a = 1n; a <= 24n; a++)
      for (let b = 1n; b <= 24n; b++) {
        const steps = stackOf(a, b)!;
        const at = steps.findIndex(([m, n]) => a * BigInt(m) === b * BigInt(n));
        expect(at).toBe(steps.length - 1);
        const [m, n] = steps[at];
        expect(a * BigInt(m)).toBe(lcm(a, b));
        expect(b * BigInt(n)).toBe(lcm(a, b));
        // 每一步只多一排，而且加的是比較短的那邊
        for (let i = 1; i < steps.length; i++) {
          const [p, q] = steps[i - 1];
          const [r, s] = steps[i];
          if (r - p + (s - q) !== 1 || r > p !== a * BigInt(p) < b * BigInt(q)) throw new Error(`${a} × ${b} 第 ${i} 步加錯邊`);
        }
      }
  });
  it('十三年蟬和十七年蟬：221 年', () => {
    const steps = stackOf(13n, 17n)!;
    expect(steps[steps.length - 1]).toEqual([17, 13]);
    expect(17 * 13).toBe(221);
  });
  it('要排太多塊就不畫', () => expect(stackOf(1920n, 1081n)).toBe(null));
  it('走到一半的大小', () => {
    const f = floorOf(20n, 12n);
    const steps = stackOf(20n, 12n)!;
    expect(stackSize(f, steps, 0)).toEqual({ w: 20, h: 12 });
    expect(stackSize(f, steps, 0.5)).toEqual({ w: 20, h: 18 });
    expect(stackSize(f, steps, steps.length - 1)).toEqual({ w: 60, h: 60 });
  });
});

describe('換你的兩題', () => {
  it('兩邊都不超過 40，切得出 7 種大小的只有 34 × 21，而且沒有 8 種的', () => {
    const found: string[] = [];
    for (let a = 1n; a <= 40n; a++) for (let b = 1n; b <= a; b++) if (euclid(a, b).length >= 7) found.push(`${a}×${b}=${euclid(a, b).length}`);
    expect(found).toEqual(['34×21=7']);
  });
  it('89 × 55 是一百以內最難切的，9 種', () => {
    let [most, at] = [0, ''];
    for (let a = 1n; a <= 100n; a++) for (let b = 1n; b <= a; b++) if (euclid(a, b).length > most) [most, at] = [euclid(a, b).length, `${a}×${b}`];
    expect([most, at]).toEqual([9, '89×55']);
  });
  it('紅磚剛好 7、又不能互相整除，隨便就找得到（21 × 14）', () => {
    expect(gcd(21n, 14n)).toBe(7n);
    expect(21n % 14n).not.toBe(0n);
  });
  it('幾十位的數：後面的磚小到變成 0，聲音不會算不完，動畫也不用等看不見的那幾十刀', () => {
    const f = floorOf(314159265358979323846264338327950288419716939937510n, 271828182845904523536028747135266249775724709369995n);
    expect(f.strips.some((s) => s.s === 0)).toBe(true);
    for (const s of f.strips) expect(pitchOf(s.s, f)).toBeLessThanOrEqual(1250);
    expect(f.beats).toBeLessThan(60);
  });
  it('紅磚的音是每一種磚的泛音', () => {
    const f = floorOf(1920n, 1080n);
    for (const s of f.strips) expect(Number.isInteger((pitchOf(f.tile, f) * 2 ** 10) / pitchOf(s.s, f))).toBe(true);
  });
  it('一邊 61 位、一邊 2 位：短邊在圖上是 0，鏡頭還是框得出東西', () => {
    for (const f of [floorOf(3n * 10n ** 60n, 12n), floorOf(12n, 3n * 10n ** 60n)]) {
      expect(Math.min(f.w, f.h)).toBe(0);
      const { w, h } = frameOf(f);
      expect(Math.min(w, h)).toBeGreaterThan(0);
      for (const s of f.strips) expect(Number.isFinite(pitchOf(s.s, f))).toBe(true);
    }
    expect(frameOf({ w: 16, h: 9 })).toEqual({ w: 16, h: 9 });
  });
});

describe('角旁邊那句話', () => {
  const wide = (t: string) => t.length * 17;
  it('角在哪裡都寫得下，手機 360 寬也一樣', () => {
    for (const w of [360, 390, 844])
      for (let x = 40; x <= w - 26; x++) {
        const { text, side } = hintSpot(x, 8, w - 8, 34, wide);
        const [from, to] = side < 0 ? [x - 34 - wide(text), x - 34] : [x + 34, x + 34 + wide(text)];
        expect([from >= 8, to <= w - 8]).toEqual([true, true]);
        expect(text).not.toBe('拉我');
      }
  });
  it('放得下就寫整句、寫在左邊', () => {
    expect(hintSpot(300, 8, 382, 34, wide)).toEqual({ text: '拉這個角，換一塊地板', side: -1 });
    expect(hintSpot(120, 8, 382, 34, wide)).toEqual({ text: '拉這個角，換一塊地板', side: 1 });
    expect(hintSpot(195, 8, 382, 34, wide)).toEqual({ text: '拉這個角', side: -1 });
  });
});
