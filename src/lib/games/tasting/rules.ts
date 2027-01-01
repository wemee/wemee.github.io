/** 《我看看就好》的規則數字。要調手感只改這裡，改完跑 npm run test:sim 看節奏還對不對 */
import type { ClerkId } from './types';

/** 一秒幾步 */
export const TICKS = 60;

export const RULES = {
  bills: 3,
  /** 開場與被攔之後，大家站好的時間（秒） */
  ready: 1.2,
  /** 提早按的轉彎記住多久（秒）：大約是兩格半的路 */
  memory: 0.6,
  /** 離路口中心還有這麼多格就可以先切過去；過頭一點點也還轉得回來 */
  cutEarly: 0.35,
  cutLate: 0.25,
  /** 兩個人的中心靠近到幾格算碰到。比一格小很多，擦身而過不算 */
  touch: 0.6,
  /** 咬一口之後放慢多久（秒）、剩幾成速度。沿路都有得吃就等於一直慢 */
  bite: 0.2,
  biteSpeed: 0.88,
  /** 嚼多久（秒），只給畫面用 */
  chew: 0.45,
  /** 店員在電梯裡、被殺價時、回服務台、走出來各多快（前兩個是倍率，後兩個是每秒幾格） */
  liftSpeed: 0.5,
  scaredSpeed: 0.58,
  askSpeed: 11,
  leaveSpeed: 3,
  /** 「我去問一下店長」在服務台裡問多久（秒） */
  askTime: 1.5,
  /** 殺價剩幾秒時提醒 */
  hurry: 2,
  /** 省下的錢（元）：一口試吃、一張折價券、連續成交四個（100 元的東西打八折、六折、五折、買一送一） */
  eat: 1,
  coupon: 5,
  deals: [20, 40, 50, 100],
  /** 限時特賣：吃掉幾成時出現、放幾秒、依種類省幾元 */
  specialAt: [0.35, 0.7],
  specialFor: 9,
  specials: [30, 50, 80, 120],
  /** 幾個人排成一串、連續幾秒算一招 */
  train: 2,
  trainFor: 3,
  /** 換你當樓管：這麼久還沒攔到，他就吃飽走了（秒） */
  dutyFor: 90,
} as const;

/** 一層樓的難度 */
export interface Pace {
  /** 每秒幾格 */
  shopper: number;
  clerk: number;
  /** 殺價幾秒 */
  haggle: number;
  /** 輪替：顧攤、出動、顧攤……（秒），用完之後一直出動 */
  shifts: readonly number[];
  /** 從服務台出來的時間（秒） */
  out: Record<ClerkId, number>;
}

const FLOORS: readonly Pace[] = [
  { shopper: 5.2, clerk: 3.8, haggle: 7, shifts: [7, 14, 7, 16, 6, 20, 5], out: { jerky: 0, mochi: 4, milk: 18, orange: 32 } },
  { shopper: 5.4, clerk: 4.3, haggle: 6, shifts: [6, 17, 6, 20, 5, 25, 5], out: { jerky: 0, mochi: 3, milk: 10, orange: 20 } },
  { shopper: 5.6, clerk: 4.6, haggle: 5.5, shifts: [5, 20, 5, 24, 4], out: { jerky: 0, mochi: 2, milk: 7, orange: 13 } },
];

/** 第幾層（從 0 起算）的節奏。三層走完回到第一層，從此每層再快一點、殺價再短一點，第九層左右封頂 */
export function paceOf(level: number): Pace {
  if (level < FLOORS.length) return FLOORS[level];
  const more = level - FLOORS.length + 1;
  return {
    shopper: Math.min(6.3, 5.6 + 0.1 * more),
    clerk: Math.min(6.1, 4.6 + 0.25 * more),
    haggle: Math.max(2.5, 5.5 - 0.5 * more),
    shifts: [4, 25, 4],
    out: { jerky: 0, mochi: 1, milk: 4, orange: 8 },
  };
}

/** 換你當樓管：沒有顧攤、沒有折價券，四個人差不多同時出來 */
export const DUTY: Pace = { shopper: 5.2, clerk: 3.7, haggle: 0, shifts: [], out: { jerky: 0, mochi: 1, milk: 2, orange: 3 } };
