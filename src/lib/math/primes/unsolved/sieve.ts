/** 分段篩：一次只看一小段，記憶體不會跟著走遠而變大。給 worker 用，沒有 DOM */

/** 到 √n 為止的質數，不夠了自己加長 */
function createBase() {
  let limit = 1 << 10;
  let list = simple(limit);
  return (max: number): Uint32Array => {
    if (max > limit) { while (limit < max) limit *= 2; list = simple(limit); }
    return list;
  };
}

export function simple(limit: number): Uint32Array {
  const bad = new Uint8Array(limit + 1);
  const out: number[] = [];
  for (let i = 2; i <= limit; i++) {
    if (bad[i]) continue;
    out.push(i);
    for (let j = i * i; j <= limit; j += i) bad[j] = 1;
  }
  return Uint32Array.from(out);
}

/** 只看奇數。fill 之後 out[i] = 1 表示 lo + 2i 是質數，lo 要是奇數 */
export function createPrimeSieve() {
  const base = createBase();
  return (out: Uint8Array, lo: number) => {
    const hi = lo + 2 * out.length;
    const primes = base(Math.ceil(Math.sqrt(hi)));
    out.fill(1);
    for (let k = 1; k < primes.length; k++) {
      const p = primes[k]!;
      if (p * p >= hi) break;
      let m = Math.max(p * p, Math.ceil(lo / p) * p);
      if (m % 2 === 0) m += p;
      for (let i = (m - lo) / 2; i < out.length; i += p) out[i] = 0;
    }
    if (lo === 1) out[0] = 0;
  };
}

/** 2、3、5 的低次方每隔這麼多個數就重複一次，做成一塊樣板直接複製，省掉一半的工 */
const TILE = 64 * 27 * 25;
/** 一段多長。要是 TILE 的倍數 */
export const BLOCK = TILE * 6;

/**
 * 每個數拆成質數有幾塊（重複的也算），只問奇數還是偶數。
 * fill 之後 out[i] = 1 表示 lo + i 有奇數塊。lo 要是 BLOCK 的倍數，out 長度是 BLOCK。
 *
 * 每遇到一個質因數就加一個奇數：最低位元記單雙，其餘的位元粗略記「已經乘到多大」（4 × log₂）。
 * 只用 √hi 以下的質數篩，加完離自己還差很遠的，就是還藏著一塊更大的質數，單雙再翻一次。
 */
export function createParitySieve() {
  const base = createBase();
  const code = (p: number) => 2 * Math.round(2 * Math.log2(p)) + 1;
  const tile = new Uint8Array(TILE);
  for (const [p, top] of [[2, 64], [3, 27], [5, 25]] as const) {
    for (let q = p as number; q <= top; q *= p) for (let i = 0; i < TILE; i += q) tile[i]! += code(p);
  }
  const done: Record<number, number> = { 2: 64, 3: 27, 5: 25 };

  return (out: Uint8Array, lo: number) => {
    const hi = lo + BLOCK;
    for (let i = 0; i < BLOCK; i += TILE) out.set(tile, i);
    for (const p of base(Math.ceil(Math.sqrt(hi)))) {
      if (p * p >= hi) break;
      const c = code(p);
      for (let q = p * (done[p] ?? 1); q < hi; q *= p) {
        for (let i = Math.ceil(lo / q) * q - lo; i < BLOCK; i += q) out[i]! += c;
      }
    }
    // 拆完的至少有 4 log₂ n，沒拆完的至少差 27，切在中間
    const cut = 4 * Math.log2(hi) - 14;
    if (lo) for (let i = 0; i < BLOCK; i++) { const v = out[i]!; out[i] = (v & 1) ^ (v < cut ? 1 : 0); }
    else for (let i = 1; i < BLOCK; i++) { const v = out[i]!; out[i] = (v & 1) ^ (v < 4 * Math.log2(i) - 14 ? 1 : 0); }
  };
}
