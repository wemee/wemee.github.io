import { describe, expect, it } from 'vitest';
import { SURE_BELOW, curves, factor, factorSmall, gather, isPrime, nextPrime, powMod, rho, sieve, squareRoot, type Factor } from './prime';

const back = (fs: Factor[]) => fs.reduce((p, f) => p * f.prime ** BigInt(f.power), 1n);
const show = (fs: Factor[]) => fs.map((f) => `${f.prime}^${f.power}`).join(' ');

describe('質數檢查', () => {
  it('5000 以內和篩出來的一模一樣', () => {
    const primes = new Set(sieve(5000));
    for (let n = 0; n <= 5000; n++) if ((isPrime(BigInt(n)) === 'sure') !== primes.has(n)) throw new Error(`${n} 判斷錯了`);
  });
  it('0、1、負數都不是；2 是', () => {
    for (const n of [0n, 1n, -7n]) expect(isPrime(n)).toBe('no');
    expect(isPrime(2n)).toBe('sure');
  });
  it('舊版會卡 12 秒的 9007199254740881，現在馬上知道', () => expect(isPrime(9007199254740881n)).toBe('sure'));
  it('騙得過前 9 個、前 12 個質數的合數，騙不過 13 個', () => {
    // 出處：OEIS A014233，前 k 個質數當底時最小的漏網之魚
    for (const n of [2047n, 1373653n, 25326001n, 3215031751n, 2152302898747n, 3474749660383n, 341550071728321n, 3825123056546413051n, 318665857834031151167461n])
      expect(isPrime(n)).toBe('no');
    expect(isPrime(SURE_BELOW)).toBe('no'); // 它自己就是第 13 個
  });
  it('卡邁克爾數不會被當成質數', () => {
    for (const n of [561n, 1105n, 1729n, 2465n, 2821n, 6601n, 8911n, 101101n]) expect(isPrime(n)).toBe('no');
  });
  it('很大的只敢說幾乎一定', () => {
    expect(isPrime(2n ** 127n - 1n)).toBe('likely');
    expect(isPrime(2n ** 128n + 1n)).toBe('no');
    expect(isPrime((2n ** 89n - 1n) * (2n ** 107n - 1n))).toBe('no');
  });
  it('前一個、後一個質數', () => {
    expect(nextPrime(360n)).toBe(367n);
    expect(nextPrime(360n, -1n)).toBe(359n);
    expect(nextPrime(2n, -1n)).toBe(null);
    expect(nextPrime(0n)).toBe(2n);
    expect(nextPrime(-9n)).toBe(2n);
  });
});

describe('分解', () => {
  it('1～1200 乘回去都對，而且拆出來的都是質數', () => {
    for (let n = 1n; n <= 1200n; n++) {
      const f = factor(n);
      expect(back(f)).toBe(n);
      expect(factorSmall(n)).toEqual(f);
      for (const { prime } of f) expect(isPrime(prime)).toBe('sure');
    }
  });
  it('1 沒有質因數', () => expect(factor(1n)).toEqual([]));
  it('1903 年 Cole 在黑板上算的那一題', () => expect(show(factor(2n ** 67n - 1n))).toBe('193707721^1 761838257287^1'));
  it('平方、立方、兩個差不多大的質數', () => {
    expect(show(factor(1000003n ** 2n))).toBe('1000003^2');
    expect(show(factor(1000003n ** 3n))).toBe('1000003^3');
    expect(show(factor(999999937n * 1000000007n))).toBe('999999937^1 1000000007^1');
  });
  it('30 位，兩個 15 位的質數：交給橢圓曲線', () => {
    const [p, q] = [nextPrime(314159265358979n)!, nextPrime(271828182845904n)!];
    const d = curves(p * q);
    expect([p, q]).toContain(d);
  });
  it('rho 對小合數都找得到真正的因數', () => {
    for (let n = 4n; n < 1500n; n++) {
      if (isPrime(n) !== 'no') continue;
      const d = rho(n);
      expect(d > 1n && d < n && n % d === 0n).toBe(true);
    }
  });
  it('太大的 factorSmall 不硬拆', () => {
    expect(factorSmall(10n ** 15n + 37n)).toBe(null);
    expect(show(factorSmall(2n ** 90n)!)).toBe('2^90');
  });
  it('一邊拆一邊回報', () => {
    const found: string[] = [];
    factor(360n, { found: (p) => found.push(String(p)) });
    expect(found.sort()).toEqual(['2', '2', '2', '3', '3', '5']);
  });
});

describe('小工具', () => {
  it('開平方', () => {
    for (let n = 1n; n < 2000n; n++) expect(squareRoot(n * n)).toBe(n);
    expect(squareRoot(99n)).toBe(null);
    expect(squareRoot((10n ** 40n + 1n) ** 2n)).toBe(10n ** 40n + 1n);
  });
  it('次方取餘', () => {
    expect(powMod(3n, 200n, 1000007n)).toBe(3n ** 200n % 1000007n);
    expect(powMod(5n, 0n, 7n)).toBe(1n);
  });
  it('一樣的收在一起', () => expect(gather([5n, 2n, 3n, 2n])).toEqual([{ prime: 2n, power: 2 }, { prime: 3n, power: 1 }, { prime: 5n, power: 1 }]));
});
