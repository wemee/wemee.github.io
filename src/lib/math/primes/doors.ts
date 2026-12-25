/** 路上的門。最多 12 扇，滿了要進來就得換掉一個。順序就是路上的順序 */
export interface Door {
  n: number;
  /** 路牌上的一句話 */
  say: string;
  /** 蓋好了才有 */
  href?: string;
}

export const DOORS: Door[] = [
  { n: 11, say: '舊的十碼書號抄錯一個字，它一定抓得到。', href: '/math/primes/11/' },
  { n: 17, say: '費馬說，這串數永遠都是質數。', href: '/math/primes/17/' },
  { n: 53, say: '一副牌洗 52 次，剛好洗回原樣。', href: '/math/primes/53/' },
  { n: 91, say: '長得很像質數，其實敲得開。', href: '/math/primes/91/' },
  { n: 127, say: '抽一張號碼牌，中了就是大質數。', href: '/math/primes/127/' },
  { n: 181, say: '畫一張圖，它會變成質數。', href: '/math/primes/181/' },
  { n: 561, say: '它騙過了質數考試，三個面具一次戴。', href: '/math/primes/561/' },
  { n: 7393, say: '從尾巴一位一位砍，每一截都是質數。', href: '/math/primes/7393/' },
  { n: 65537, say: '很多把鎖上，都刻著這個數。', href: '/math/primes/65537/' },
];

/** 假裝成質數的：燈亮一下就露餡 */
export const FAKE: ReadonlySet<number> = new Set([91, 561]);
