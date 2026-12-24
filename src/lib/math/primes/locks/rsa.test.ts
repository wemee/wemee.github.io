import { describe, expect, it } from 'vitest';
import { factorSmall, isPrime } from '@/lib/math/numbers/prime';
import { FAR, NEAR, WALL } from './keys';
import { LONGEST, clock, doubling, fermat, fermatSteps, gcd, lockOf, mailIn, makeLock, pack, pickPrime, rough, seal, unpack, unseal } from './rsa';

describe('做一把鎖', () => {
  it('兩個質數乘起來，剛好是說好的位數', () => {
    for (const d of [12, 18, 24, 36, 54]) {
      const lock = makeLock(d);
      expect(lock.digits).toBe(d);
      expect(lock.p * lock.q).toBe(lock.n);
      expect([isPrime(lock.p), isPrime(lock.q)]).not.toContain('no');
    }
  });
  it('p − 1 不會是 65537 的倍數', () => {
    for (let i = 0; i < 50; i++) expect((pickPrime(6) - 1n) % 65537n).not.toBe(0n);
  });
});

describe('寄一句話', () => {
  it('課本的例子：p = 61、q = 53，65 鎖起來再打開', () => {
    const [block] = seal('A', lockOf(61n, 53n).n); // 第一塊是長度 1
    expect(block! < 3233n).toBe(true);
    expect(unseal(seal('A', 3233n), 61n, 53n)).toBe('A');
  });
  it('中文、emoji、滿 40 個字都回得來，每種大小的鎖都行', () => {
    for (const d of [12, 24, 36, 48, 54]) {
      const { n, p, q } = makeLock(d);
      for (const text of ['嗨', '冰箱裡的布丁是我吃的。', '𠮷野家🍮ok', '勇'.repeat(LONGEST)]) {
        const mail = mailIn(`https://wemee.github.io/math/primes/65537/#m=${pack({ n, blocks: seal(text, n) })}`)!;
        expect(mail.n).toBe(n);
        expect(unseal(mail.blocks, p, q)).toBe(text);
      }
    }
  });
  it('超過的字切掉，不會壞', () => {
    const { n, p, q } = makeLock(36);
    expect(unseal(seal('長'.repeat(99), n), p, q)).toBe('長'.repeat(LONGEST));
  });
  it('連結少一截、改一個字、亂打，都看得出來；沒有信就是沒有信', () => {
    const { n } = makeLock(36);
    const code = pack({ n, blocks: seal('布丁', n) });
    for (let cut = 1; cut < code.length; cut += 5) expect(unpack(code.slice(0, -cut))).toBeNull();
    // 最後一個字有幾個 bit 用不到，改了等於沒改，所以不試它
    for (let i = 0; i < code.length - 1; i++) expect(unpack(code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1))).toBeNull();
    expect(mailIn('#m=')).toBeNull();
    expect(mailIn('#m=<script>')).toBeNull();
    expect(mailIn('今天天氣不錯')).toBeUndefined();
    // 從聊天室整段複製，連結後面會黏著中文標點
    expect(mailIn(`看這個：https://wemee.github.io/#m=${code}。快拆！`)?.n).toBe(n);
  });
  it('用錯質數打不開', () => {
    const { n } = makeLock(36);
    const other = makeLock(36);
    expect(unseal(seal('布丁是我吃的', n), other.p, other.q)).not.toBe('布丁是我吃的');
  });
  it('拿掉看不見的控制字元', () => {
    const { n, p, q } = makeLock(36);
    expect(unseal(seal('a\u202eb\nc', n), p, q)).toBe('abc');
    // 靠看不見的字黏起來的表情符號不能散掉
    expect(unseal(seal('👩\u200d🍳', n), p, q)).toBe('👩\u200d🍳');
  });
});

describe('撞到同一個質數', () => {
  it('十二把都是 617 位，66 對裡只有一對撞到', () => {
    expect(WALL).toHaveLength(12);
    const hits: [number, number, bigint][] = [];
    WALL.forEach((a, i) => {
      expect(String(a)).toHaveLength(617);
      WALL.slice(i + 1).forEach((b, k) => { const g = gcd(a, b); if (g > 1n) hits.push([i, i + 1 + k, g]); });
    });
    expect(hits.map(([i, j]) => [i, j])).toEqual([[2, 9]]);
    const g = hits[0]![2];
    expect(isPrime(g)).toBe('likely');
    expect(isPrime(WALL[2]! / g)).toBe('likely');
    expect(isPrime(WALL[9]! / g)).toBe('likely');
  });
});

describe('兩個質數靠太近', () => {
  const walk = (n: bigint, most: number) => {
    const w = fermat(n);
    for (let i = 1; i <= most; i++) { const hit = w.try(); if (hit) return { i, hit }; }
    return null;
  };
  it('費馬自己的例子：2,027,651,281 第 12 次中，44021 × 46061', () => {
    expect(walk(2027651281n, 20)).toEqual({ i: 12, hit: [44021n, 46061n] });
    expect(fermatSteps(44021n, 46061n)).toBe(12n);
    expect(walk(5959n, 9)).toEqual({ i: 3, hit: [59n, 101n] });
  });
  it('617 位的鎖，九格就中；兩個質數前面一百多位一模一樣', () => {
    expect(String(NEAR)).toHaveLength(617);
    const { i, hit } = walk(NEAR, 20)!;
    expect(i).toBe(9);
    expect(hit[0] * hit[1]).toBe(NEAR);
    expect(hit.map(isPrime)).toEqual(['likely', 'likely']);
    const [a, b] = hit.map(String) as [string, string];
    expect(a.slice(0, 150)).toBe(b.slice(0, 150));
  });
  it('好好挑的那把，走五千格也不會中', () => {
    expect(String(FAR.p * FAR.q)).toHaveLength(617);
    expect([isPrime(FAR.p), isPrime(FAR.q)]).toEqual(['likely', 'likely']);
    expect(walk(FAR.p * FAR.q, 5000)).toBeNull();
    expect(String(fermatSteps(FAR.p, FAR.q))).toHaveLength(306);
  });
});

describe('時間', () => {
  it('每多 3 位翻倍，就算得出 3', () => {
    const runs = [24, 30, 36, 42].map((digits) => ({ digits, ms: 10 * 2 ** ((digits - 24) / 3) }));
    expect(doubling(runs)).toBeCloseTo(3);
    expect(doubling(runs.slice(0, 2))).toBeNull();
    expect(doubling([...runs].map((r, i) => ({ ...r, ms: 100 - i })))).toBeNull();
  });
  it('單位', () => {
    expect(clock(0.00005)).toEqual(['50', '奈秒']);
    expect(clock(0.31)).toEqual(['0.31', '毫秒']);
    expect(clock(2140)).toEqual(['2.1', '秒']);
    expect([rough(3456), rough(1234567), rough(4.21e8), rough(3e12)]).toEqual(['3500', '120 萬', '4.2 億', '3 兆']);
  });
  it('12 位以內的當場就拆得完', () => {
    expect(factorSmall(makeLock(12).n)).toHaveLength(2);
  });
});
