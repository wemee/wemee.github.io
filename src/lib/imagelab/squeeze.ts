/** 要多小就夾多緊：從「目標大小」反推品質。編碼一次要幾十到幾百毫秒，所以每一次都要猜得準 */

export interface Sample { q: number; bytes: number }

/**
 * 品質對檔案大小的曲線。形狀先從小樣本來（拿圖上幾塊拼起來試壓），
 * 之後每真的壓一次整張，就把曲線往真實的大小拉過去。
 */
export class Curve {
  private real: Sample[] = [];
  constructor(private shape: Sample[]) {
    this.shape = [...shape].sort((a, b) => a.q - b.q);
  }

  add(q: number, bytes: number) {
    this.real = [...this.real.filter((s) => s.q !== q), { q, bytes }].sort((a, b) => a.q - b.q);
  }

  bytesAt(q: number): number {
    const exact = this.real.find((s) => s.q === q);
    if (exact) return exact.bytes;
    return Math.exp(this.prior(q) + this.offset(q));
  }

  /** 猜哪個品質會剛好不超過 target，1～100 的整數 */
  guess(target: number): number {
    let lo = 1, hi = 100;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (this.bytesAt(mid) <= target) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private prior = (q: number) => between(this.shape, q, (s) => Math.log(s.bytes));
  private offset(q: number): number {
    return this.real.length ? between(this.real, q, (s) => Math.log(s.bytes) - this.prior(s.q)) : 0;
  }
}

function between(list: Sample[], q: number, of: (s: Sample) => number): number {
  const after = list.findIndex((s) => s.q >= q);
  if (after === 0) return of(list[0]);
  if (after < 0) return of(list[list.length - 1]);
  const a = list[after - 1], b = list[after];
  return of(a) + ((of(b) - of(a)) * (q - a.q)) / (b.q - a.q);
}

export interface Fit<T> { q: number; bytes: number; made: T; tries: number }

/**
 * 找出不超過 target 的最高品質。差不到 3% 就算數，多半三次以內；曲線不可靠時（減色 PNG 的大小會忽大忽小）改成對半切，保證找得完。
 * 壓到底還是太大就回傳 null（這時只能縮尺寸）。
 */
export async function fitUnder<T>(target: number, curve: Curve, make: (q: number) => Promise<{ bytes: number; made: T }>): Promise<Fit<T> | null> {
  let lo = 1, hi = 100;
  let best: Fit<T> | null = null;
  for (let tries = 1; lo <= hi; tries++) {
    const q = tries > 8 ? (lo + hi) >> 1 : Math.min(Math.max(curve.guess(target), lo), hi);
    const { bytes, made } = await make(q);
    curve.add(q, bytes);
    if (bytes <= target) {
      best = { q, bytes, made, tries };
      if (bytes >= target * 0.97) return best;
      lo = q + 1;
    } else hi = q - 1;
  }
  return best;
}

/**
 * 同樣的大小，尺寸縮到多少才不會糊。
 * 「看不出差別」的檔案大小大約跟面積走（範例照從 2400 縮到 400 px，實測是邊長的 1.75～2.5 次方）。
 */
export function edgeFor(target: number, clearBytes: number, edge: number): number {
  const k = Math.min(1, (target / clearBytes) ** 0.5);
  const px = edge * k;
  // 挑一個像人選的數字
  const step = px > 1000 ? 100 : px > 300 ? 20 : 10;
  return Math.max(16, Math.min(edge, Math.floor(px / step) * step));
}

/** '500'、'500k'、'1.5 MB' 都看得懂。沒寫單位：100 以上當 KB、更小的當 MB 才合理 */
export function parseSize(text: string): number | null {
  const m = /^\s*([\d.,]+)\s*(b|k|kb|m|mb)?\s*$/i.exec(text.normalize('NFKC'));
  const n = m ? parseFloat(m[1].replace(/,/g, '')) : NaN;
  if (!(n > 0)) return null;
  const unit = m![2]?.[0].toLowerCase() ?? (n < 20 ? 'm' : 'k');
  return Math.round(n * { b: 1, k: 1000, m: 1e6 }[unit as 'b' | 'k' | 'm']);
}
