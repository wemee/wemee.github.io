/**
 * 質數的懸案，現況的唯一來源。各頁要講「解開了沒」一律讀這裡，不要自己寫一份。
 * 改現況時連 checked 和 sources 一起改；沒查到出處就不要寫。
 */
export type CaseState = '未解' | '有證明，還在等人審' | '有人宣稱，還沒被接受';

export interface Source { label: string; url: string }

export interface Case {
  id: 'riemann' | 'twin' | 'goldbach' | 'chowla' | 'collatz' | 'fermat' | 'mersenne' | 'recipe' | 'artin' | 'ulam';
  name: string;
  /** 沒學過也看得懂的一句話 */
  claim: string;
  state: CaseState;
  /** 現在到哪裡了 */
  status: string;
  /** 畫面上只放得下一句的時候用 */
  short?: string;
  /** 查證日期 YYYY-MM-DD */
  checked: string;
  /** 第一個最重要，單子正面只放得下它 */
  sources: Source[];
  /** 站上哪裡玩得到 */
  play?: { label: string; href: string };
}

export const CASES: Case[] = [
  {
    id: 'riemann', name: '黎曼猜想',
    claim: '質數有多密，有一條算得出來的曲線；實際和曲線的誤差，永遠小到像丟銅板。',
    state: '有證明，還在等人審',
    status: '2026 年 11 月 20 日 Levent Alpöge 公布證明，過程有 AI 協助；隔天 Lean FRO 和 Mathlib Initiative 確認電腦檢查通過。人還在讀：有人把重寫過的易讀版拆成 803 份請大家看，到 12 月 18 日有 3 份過關。查不到同儕審查後的正式發表。',
    checked: '2026-12-25',
    sources: [
      { label: 'Lean 的聲明', url: 'https://leanprover-community.github.io/blog/posts/riemann-hypothesis/' },
      { label: 'Clay，12 月 23 日', url: 'https://www.claymath.org/news/millennium-prize-problems-update/' },
      { label: '803 份的進度', url: 'https://arxiv.org/abs/2612.08225' },
      { label: 'Wikipedia', url: "https://en.wikipedia.org/wiki/Alp%C3%B6ge's_proof_of_the_Riemann_hypothesis" },
    ],
  },
  {
    id: 'twin', name: '孿生質數猜想',
    claim: '差 2 的兩盞燈，例如 11 和 13，往後走永遠還會再遇到。',
    state: '未解',
    status: '2013 年張益唐第一次證明：有某個固定的距離，往後走永遠會再出現。隔年大家把它壓到 246 以內，離 2 還差一截。2026 年有人喊到更低，都還在等審。',
    checked: '2026-12-25',
    sources: [{ label: 'MathWorld', url: 'https://mathworld.wolfram.com/BoundedGapsBetweenPrimes.html' }],
    play: { label: '拿尺去量', href: '/math/primes/#ruler' },
  },
  {
    id: 'goldbach', name: '哥德巴赫猜想',
    claim: '比 2 大的每個偶數，都能拆成兩個質數相加。',
    state: '未解',
    status: '電腦從頭檢查到 4×10¹⁸，一個例外都沒有。但檢查不是證明，被接受的證明還沒有出現。',
    checked: '2026-12-25',
    sources: [
      { label: '檢查的人', url: 'https://sweet.ua.pt/tos/goldbach.html' },
      { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Goldbach%27s_conjecture' },
    ],
    play: { label: '把路對摺', href: '/math/primes/#fold' },
  },
  {
    id: 'chowla', name: '喬拉猜想',
    claim: '數每個數拆出幾塊質數，看是奇數還是偶數。一路記下來，跟丟銅板一樣沒有規律。',
    state: '有人宣稱，還沒被接受',
    status: '只看兩個位置的，2026 年 9 月 OpenAI 公布一份證明；不管幾個位置的，12 月 Vlado Vojdanovski 也公布一份。兩份主要都是 AI 寫的，電腦檢查過，查不到同儕審查。12 月那份自己標明：只有一部分有人讀懂。',
    checked: '2026-12-25',
    sources: [
      { label: '12 月那份', url: 'https://hexagonmath.org/2612.02033v2' },
      { label: '9 月那份', url: 'https://github.com/openai/math/blob/main/lean/docs/007.md' },
      { label: '那份怎麼寫的', url: 'https://github.com/openai/math' },
      { label: '電腦檢查的紀錄', url: 'https://github.com/LeanPool/lean-pool/pull/1412' },
    ],
  },
  {
    id: 'collatz', name: '考拉茲猜想',
    claim: '偶數就除以 2，奇數就乘 3 加 1。不管從哪裡開始，最後都會掉回 1。它不是質數的題目，只是一樣講起來簡單、解起來要命。',
    state: '未解',
    status: '比 2⁷¹ 小的數全部試過，都掉回 1。沒有被接受的證明，也沒有人找到反例。',
    checked: '2026-12-25',
    sources: [
      { label: 'MathAtlas', url: 'https://mathatlas.app/collatz-conjecture/where-it-stands' },
      { label: '檢查的進度', url: 'https://pcbarina.fit.vutbr.cz/' },
    ],
  },
  {
    id: 'fermat', name: '第六個費馬質數',
    claim: '3、5、17、257、65537 之後，這串數裡還有沒有質數。',
    state: '未解',
    status: '第六個到第三十三個（F5 到 F32）全部確定不是質數，第一個不知道的是 F33。其中 F20 和 F24 確定不是質數，卻沒有人找得到它們的任何一個因數。',
    short: '第六個到第三十三個，全部確定不是質數。再下一個，沒有人知道。',
    checked: '2026-12-25',
    sources: [
      { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Fermat_number' },
    ],
    play: { label: '跟費馬賭一把', href: '/math/primes/17/' },
  },
  {
    id: 'mersenne', name: '梅森質數有沒有無限多個',
    claim: '2 連乘很多次再減 1，會一直遇到質數，永遠遇不完。',
    state: '未解',
    status: '目前找到 52 個。最大的那個排第 52 只是暫定，中間還有二十四萬個號碼沒有複查完。',
    checked: '2026-12-25',
    sources: [
      { label: 'GIMPS 的清單', url: 'https://www.mersenne.org/primes/' },
      { label: '進度', url: 'https://www.mersenne.org/report_milestones/' },
    ],
    play: { label: '抽一張號碼牌', href: '/math/primes/127/' },
  },
  {
    id: 'recipe', name: '找大質數的捷徑',
    claim: '說好要幾位數，不碰運氣就能很快找到一個質數，而且保證找得到。',
    state: '未解',
    status: '2023 年有人往前推了一步：有無限多種位數做得到，但不是每一種，而且過程還是要用到亂數。',
    checked: '2026-12-25',
    sources: [{ label: '2023 年那篇', url: 'https://arxiv.org/abs/2305.15140' }],
    play: { label: '畫一張圖，讓電腦去猜', href: '/math/primes/181/' },
  },
  {
    id: 'artin', name: '繞滿整圈的質數',
    claim: '像 7、17、19 這種質數，拿 1 去除，小數要繞到最長才會重複。這樣的質數有無限多個。',
    state: '有證明，還在等人審',
    status: '2026 年 10 月 OpenAI 公布一份證明；12 月又有人從另一條路算出比例，大約每一百個質數有三十七個，電腦檢查過。查不到同儕審查後的正式發表，Wikipedia 還寫未解。',
    checked: '2026-12-25',
    sources: [
      { label: 'MathWorld', url: 'https://mathworld.wolfram.com/ArtinsSecondConjecture.html' },
      { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Artin%27s_conjecture_on_primitive_roots' },
    ],
    play: { label: '洗一副牌', href: '/math/primes/53/' },
  },
  {
    id: 'ulam', name: '斜線為什麼特別亮',
    claim: '把數字捲成螺旋，有些斜線上的質數特別多，而且會一直多下去。',
    state: '未解',
    status: '1923 年 Hardy 和 Littlewood 寫出公式，預測每條線上有多少質數，和數出來的很合，但沒有人證明得出來。連隨便一條這種線上有沒有無限多個質數，都還沒有人證明。',
    checked: '2026-12-25',
    sources: [{ label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Ulam_spiral' }],
    play: { label: '把路捲起來', href: '/math/primes/#coil' },
  },
];

export const caseOf = (id: Case['id']): Case => CASES.find((c) => c.id === id)!;

/** 已經破掉的舊案。查了九億多個數都對，後來還是錯的 */
export const POLYA = {
  id: 'polya', name: '波利亞猜想',
  claim: '每個數拆成質數，數有幾塊。從 2 開始不管數到哪裡，奇數塊的那一隊，人都不會比偶數塊的少。',
  state: '有反例，結案',
  status: '1919 年波利亞提出來；他沒說它是真的，只說它要是真的，黎曼猜想就會跟著成立。1958 年 Haselgrove 證明它一定會出錯，1980 年 Minoru Tanaka 找到最小的反例：906,150,257。',
  checked: '2026-12-25',
  sources: [{ label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/P%C3%B3lya_conjecture' }],
} satisfies Omit<Case, 'id' | 'state'> & { id: 'polya'; state: string };

/** 會被刷新的紀錄。文字裡要用到「目前最大」「查到哪裡」就讀這裡 */
export interface Mark {
  id: 'prime' | 'mersenne' | 'twin' | 'goldbach' | 'collatz' | 'riemann';
  label: string;
  /** 寫給人看的 */
  value: string;
  /** 拿來算的，太大放不進去的沒有 */
  n?: number;
  /** 幾位數 */
  digits?: number;
  /** 2^p − 1 的那個 p */
  p?: number;
  /** 什麼時候、誰 */
  by: string;
  checked: string;
  sources: Source[];
}

export const RECORDS: Mark[] = [
  {
    id: 'prime', label: '已知最大的質數', value: '2^136279841 − 1', digits: 41024320, p: 136279841, by: '2024 年 10 月，Luke Durant 與 GIMPS', checked: '2026-12-25',
    sources: [{ label: 'GIMPS', url: 'https://www.mersenne.org/primes/' }],
  },
  {
    id: 'mersenne', label: '梅森質數的號碼，每一個都至少驗過一次，到', value: '1.43 億', n: 1.43e8, by: 'GIMPS', checked: '2026-12-25',
    sources: [{ label: '進度', url: 'https://www.mersenne.org/report_milestones/' }],
  },
  {
    id: 'twin', label: '已知最大的一對孿生質數', value: '2996863034895 × 2^1290000 ± 1', digits: 388342, by: '2016 年 9 月', checked: '2026-12-25',
    sources: [{ label: 'PrimePages', url: 'https://t5k.org/top20/page.php?id=1' }],
  },
  {
    id: 'goldbach', label: '哥德巴赫猜想檢查到', value: '4×10¹⁸', n: 4e18, by: '2012 年，Tomás Oliveira e Silva 等人', checked: '2026-12-25',
    sources: [{ label: '檢查的人', url: 'https://sweet.ua.pt/tos/goldbach.html' }],
  },
  {
    id: 'collatz', label: '考拉茲猜想檢查到', value: '2⁷¹', n: 2 ** 71, by: '2025 年 1 月，David Barina', checked: '2026-12-25',
    sources: [{ label: '檢查的進度', url: 'https://pcbarina.fit.vutbr.cz/' }],
  },
  {
    // 不是一盞一盞數的：先查過 3×10¹² 高度以內的零點，再推出這個範圍的誤差不會超過
    id: 'riemann', label: '質數盞數的誤差確定沒超過，到', value: '1.1×10²⁶', n: 1.101e26, by: '2022 年，Daniel Johnston', checked: '2026-12-25',
    sources: [{ label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Riemann_hypothesis#Numerical_calculations' }],
  },
];

export const recordOf = (id: Mark['id']): Mark => RECORDS.find((r) => r.id === id)!;
