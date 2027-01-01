/** 畫在招牌、布條、價格標上的字。字型子集從這裡抓，改字記得重切 */
export const STALL_WORDS = { jerky: '肉乾', mochi: '麻糬', milk: '鮮乳', orange: '柳丁' } as const;
export const DESK_WORDS = '服務台', LIFT_WORDS = '電梯';
export const COUPON_WORD = '折', SPECIAL_WORD = '特', FLAG_WORDS = '試吃', BAG_WORD = '買';
/** 殺價成交的四張價格標，越後面越誇張 */
export const DEAL_WORDS = ['八折', '六折', '五折', '買一送一'] as const;
/** 週年慶：頭上那條大的、兩旁垂下來的 */
export const FEST_WORDS = '週年慶', BANNER_WORDS = ['全館八折起', '週年慶', '買一送一'] as const;
/** 被攔下時塞過來的那一份，上面的價錢 */
export const PRICE_WORDS = '100元';

export const SIGN_WORDS: readonly string[] = [
  ...Object.values(STALL_WORDS), DESK_WORDS, LIFT_WORDS, COUPON_WORD, SPECIAL_WORD, FLAG_WORDS, BAG_WORD, ...DEAL_WORDS, FEST_WORDS, ...BANNER_WORDS, PRICE_WORDS,
];
