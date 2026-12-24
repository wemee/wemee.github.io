/**
 * 質數的懸案，現況的唯一來源。各頁要講「解開了沒」一律讀這裡，不要自己寫一份。
 * 改現況時連 checked 和 sources 一起改；沒查到出處就不要寫。
 */
export type CaseState = '未解' | '有證明，還在等人審' | '有人宣稱，還沒被接受';

export interface Case {
  id: 'riemann' | 'twin' | 'goldbach' | 'chowla' | 'collatz';
  name: string;
  /** 沒學過也看得懂的一句話 */
  claim: string;
  state: CaseState;
  /** 現在到哪裡了 */
  status: string;
  /** 查證日期 YYYY-MM-DD */
  checked: string;
  sources: { label: string; url: string }[];
  /** 站上哪裡玩得到 */
  play?: { label: string; href: string };
}

export const CASES: Case[] = [
  {
    id: 'riemann', name: '黎曼猜想',
    claim: '質數有多密，有一條算得出來的曲線；實際和曲線的誤差，永遠小到像丟銅板。',
    state: '有證明，還在等人審',
    status: '2026 年 11 月 20 日，Levent Alpöge 公布一份用 Lean 寫的證明，過程有 AI 協助；隔天 Lean FRO 與 Mathlib Initiative 確認電腦檢查通過。還沒有同儕審查後的正式發表。',
    checked: '2026-12-25',
    sources: [
      { label: 'Lean 社群的聲明', url: 'https://leanprover-community.github.io/blog/posts/riemann-hypothesis/' },
      { label: 'Wikipedia', url: "https://en.wikipedia.org/wiki/Alp%C3%B6ge's_proof_of_the_Riemann_hypothesis" },
    ],
  },
  {
    id: 'twin', name: '孿生質數猜想',
    claim: '差 2 的兩盞燈，例如 11 和 13，往後走永遠還會再遇到。',
    state: '未解',
    status: '2013 年張益唐第一次證明有某個固定的距離會一直出現，後來大家把上限壓到 246。離 2 還差一截。',
    checked: '2026-12-25',
    sources: [{ label: 'MathWorld', url: 'https://mathworld.wolfram.com/BoundedGapsBetweenPrimes.html' }],
    play: { label: '拿尺去量', href: '/math/primes/#ruler' },
  },
  {
    id: 'goldbach', name: '哥德巴赫猜想',
    claim: '比 2 大的每個偶數，都能拆成兩個質數相加。',
    state: '未解',
    status: '電腦檢查到 4×10¹⁸，一個例外都沒有。但檢查不是證明。',
    checked: '2026-12-25',
    sources: [{ label: 'Mathematics of Computation，2014', url: 'https://www.ams.org/journals/mcom/2014-83-288/S0025-5718-2013-02787-1' }],
    play: { label: '把路對摺', href: '/math/primes/#fold' },
  },
  {
    id: 'chowla', name: '喬拉猜想',
    claim: '數每個數拆出幾塊質數，看是單數還是雙數。一路記下來，跟丟銅板一樣沒有規律。',
    state: '有人宣稱，還沒被接受',
    status: '只看兩個位置的情形，2026 年 9 月有一份 preprint 和電腦檢查過的版本，查不到同儕審查。三個位置以上還沒有證明。',
    checked: '2026-12-25',
    sources: [
      { label: 'preprint', url: 'https://raw.githubusercontent.com/openai/math/main/preprints/Ordinary-two-point-correlations-of-multiplicative-functions-September-24-2026/final.pdf' },
      { label: 'Wang & Yi', url: 'https://arxiv.org/abs/2610.16394' },
    ],
  },
  {
    id: 'collatz', name: '考拉茲猜想',
    claim: '偶數就除以 2，奇數就乘 3 加 1。不管從哪裡開始，最後都會掉回 1。它不是質數的題目，只是一樣講起來簡單、解起來要命。',
    state: '未解',
    status: '沒有被接受的證明，也沒有人找到反例。',
    checked: '2026-12-25',
    sources: [{ label: '現況整理', url: 'https://mathatlas.app/collatz-conjecture/where-it-stands' }],
  },
];

export const caseOf = (id: Case['id']): Case => CASES.find((c) => c.id === id)!;
