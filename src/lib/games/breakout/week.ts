/** 一週的煩惱，和對自訂字的回嘴。文案都在這裡，規則在 core.ts */
import { LIVES, type Twist } from './core';
import type { LookId } from './scene';

export interface Day {
  word: string;
  twist?: Twist;
  look: LookId;
  open: string;
  /** 這一關的脾氣發作時說的話 */
  during?: string;
  done: string;
}

const WEEKEND: Day = {
  word: '週末',
  twist: 'weekend',
  look: 'holiday',
  open: '週末。這個也要打嗎？',
  during: '球掉了也沒關係喔。',
  done: '你把週末也打掉了。',
};

export const WEEKS: Day[][] = [
  [
    { word: '星期一', look: 'day', open: '星期一。先打再說。', done: '星期一打掉了。才第一天。' },
    { word: '開會', twist: 'extend', look: 'day', open: '星期二，開會。一封信就能講完的那種。', during: '「那我再補充一點。」會議延長了。', done: '散會。沒有結論。' },
    { word: '報表', twist: 'double', look: 'day', open: '星期三，報表。每個數字都要對兩次。', done: '報表交了。沒有人打開。' },
    { word: '加班', twist: 'night', look: 'night', open: '星期四，加班。天黑了。', done: '下班。最後走的記得關燈。' },
    { word: '房租', twist: 'regrow', look: 'day', open: '星期五，房租。每個月都會長回來。', during: '月的房租長回來了。', done: '繳完了。下個月見。' },
    WEEKEND,
  ],
  [
    { word: '星期一', look: 'day', open: '又是星期一。', done: '第二次就熟了。' },
    { word: '主管', twist: 'lower', look: 'day', open: '星期二，主管。他會一直靠過來。', done: '他走了。可以把視窗切回來了。' },
    { word: '改版', twist: 'extend', look: 'day', open: '星期三，改版。說好這是最後一版。', during: '「可以再改一下嗎？」', done: '定稿。檔名叫「最終版_真的」。' },
    { word: '失眠', twist: 'night', look: 'night', open: '星期四，失眠。一閉眼就想到白天。', done: '睡著了。鬧鐘再三小時會響。' },
    { word: '卡費', twist: 'regrow', look: 'day', open: '星期五，卡費。分期的也會長回來。', during: '月的帳單來了。', done: '繳清了。先不要打開購物車。' },
    WEEKEND,
  ],
];

/** 第三週起兩套輪流，越來越快 */
export const dayOf = (week: number, day: number): Day => WEEKS[week % WEEKS.length][day];
export const paceOf = (week: number): number => 1 + Math.min(0.3, week * 0.06);

export const DAYS = ['一', '二', '三', '四', '五', '六日'];
export const dayName = (day: number): string => (day === 5 ? '週末' : `星期${DAYS[day]}`);

/** 這一週打到哪了。去打自己的字、關掉分頁，回來都接得上 */
export interface Trip {
  week: number;
  day: number;
  /** 剩幾天特休 */
  lives: number;
  /** 這一週的帳，週末結算 */
  broken: number;
  seconds: number;
  helped: boolean;
}
export const newTrip = (week = 0): Trip => ({ week, day: 0, lives: LIVES, broken: 0, seconds: 0, helped: false });
export const underway = (trip: Trip): boolean => trip.week > 0 || trip.day > 0;

/** 存檔是舊的、壞的，就從星期一開始 */
export function readTrip(raw: unknown): Trip {
  const trip = { ...(raw as Partial<Trip> | null) };
  const whole = (n: unknown, min: number, max: number) => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;
  const good =
    whole(trip.week, 0, 9999) && whole(trip.day, 0, 5) && whole(trip.lives, 1, LIVES) && whole(trip.broken, 0, 1e9) &&
    Number.isFinite(trip.seconds) && trip.seconds! >= 0;
  if (!good) return newTrip();
  const { week, day, lives, broken, seconds, helped } = trip as Trip;
  return { week, day, lives, broken, seconds, helped: helped === true };
}

const NUMBERS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'];
export const monthName = (month: number): string => NUMBERS[month - 1] ?? '';

/** 自己打的字：開場一句、打完一句。沒對到就用平常那句 */
const REPLIES: [RegExp, open: string | null, done: string | null][] = [
  [/挫屎勇|wemee/i, '欸，那是我。', '好，我知道了。'],
  [/老闆|主管|經理|老師/, null, '放心，他不會知道。'],
  [/前任|前男友|前女友|前夫|前妻/, null, '過去了。'],
  [/作業|考試|期末|期中|論文|報告/, null, '打掉了。但還是要交。'],
  [/薪水|存款|錢/, '這個你確定要打？', '打掉了。難怪月底會沒錢。'],
  [/週末|周末|放假|休假|連假|特休/, '這個你確定要打？', '好好的假就這樣沒了。'],
  [/AI|人工智慧|機器人/i, '電腦正在看你打。', '電腦說它記住了。'],
  [/減肥|體重|肥|脂肪/, null, '打掉了。站上去量還是一樣。'],
  [/失眠|早八|早起|鬧鐘/, null, '打完早點睡。'],
  [/磚/, '用磚砌一個磚。', null],
];

export function replyTo(text: string): { open: string; done: string } {
  const hit = REPLIES.find(([re]) => re.test(text));
  return { open: hit?.[1] ?? `「${text}」砌好了。`, done: hit?.[2] ?? `「${text}」沒了。` };
}

/** 週末剩幾小時：牆上還有幾成的磚 */
export const weekendHours = (left: number, total: number): number => Math.round((48 * left) / total);

export function weekendVerdict(hours: number, byComputer: boolean): string {
  if (byComputer) return hours ? '電腦也累了。' : '電腦不知道什麼是週末。';
  if (hours >= 48) return '你一塊都沒動。很會過日子。';
  if (hours >= 36) return '你放手了。這樣就對了。';
  if (hours >= 12) return '放手得有點晚，不過還有得睡。';
  if (hours > 0) return '剩這樣，洗個衣服就沒了。';
  return '你把週末也打掉了。星期一見。';
}

/** 跑馬錶用的短寫法 */
export const stopwatch = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const clock = (seconds: number): string => {
  const s = Math.floor(seconds);
  return s < 60 ? `${s} 秒` : `${Math.floor(s / 60)} 分 ${s % 60} 秒`;
};
