/** 被攔下那一段的重播：剪哪幾秒、旁白依序講誰。純函式，畫面在 game.ts */
import { CLERKS } from './maps';
import { TICKS } from './rules';
import type { Clerk, ClerkId, Order, PlayFrame } from './types';

/** 重播放幾倍速 */
export const SLOW = 0.62;
/** 最多倒回幾秒 */
export const BACK = 6;
/** 追了不到這麼多秒，看不出他們在瞄什麼 */
const LEAST = 2.4;

/** 旁白的一句：講誰、講哪條規則 */
export interface Line {
  clerk: ClerkId;
  /** passing＝他根本沒在追，只是剛好要回攤位 */
  rule: Order | 'passing';
  /** 包另一頭的人從誰身上拉線 */
  from: ClerkId | null;
}

export interface Tape {
  frames: readonly PlayFrame[];
  /** 沒抓到你的先講，抓到你的最後講 */
  lines: readonly Line[];
  by: ClerkId;
  /** 夠不夠清楚，值得第一次就放給人看：至少兩個人在追、而且追了夠久 */
  clear: boolean;
}

/** 線頭那一格站著誰：resting 的人也算，拉線只看位置 */
function pulledFrom(frame: PlayFrame, clerk: Clerk): ClerkId | null {
  const from = clerk.via?.from;
  if (!from) return null;
  let best: ClerkId | null = null;
  let least = 1;
  for (const c of frame.clerks) {
    const far = Math.hypot(c.x - from.x, c.y - from.y);
    if (c.id !== clerk.id && far < least) [best, least] = [c.id, far];
  }
  return best;
}

/** log 是這條命從站好到被攔下的每一步，最後一格就是被攔下的那一格 */
export function cutTape(log: readonly PlayFrame[]): Tape | null {
  const last = log[log.length - 1];
  const by = last?.caughtBy;
  if (!by) return null;
  const recent = log.slice(-BACK * TICKS);
  // 顧攤、殺價的時候他們瞄的不是你，從真的開始追的那一刻剪起，旁白才對得上地上的線
  const chasing = recent.slice(recent.findLastIndex((f) => f.resting || f.haggle > 0) + 1);
  const clean = chasing.length >= LEAST * TICKS;
  const reel = clean ? chasing : recent;
  const began = (id: ClerkId) => reel.findIndex((f) => f.clerks.some((c) => c.id === id && (c.mood === 'work' || c.mood === 'stall')));
  // 剛走出服務台的人排後面講，講到他的時候他的線才會在地上
  const cast = CLERKS.filter((id) => id !== by && began(id) >= 0 && began(id) < reel.length * 0.7).sort((a, b) => began(a) - began(b));
  // 人少就剪短一點，一句話不要撐十秒
  const frames = reel.slice(-Math.round(Math.min(BACK, 1.6 + 1.1 * (cast.length + 1)) * TICKS));
  const rules = [...cast, by].map((id) => ({ clerk: id, rule: last.clerks.find((c) => c.id === id)!.order as Line['rule'] }));
  const lines = rules.map(({ clerk, rule }, i): Line => {
    // 講到他的時候他在做什麼
    const [from, to] = spans(rules)[i].map((k) => Math.floor(k * (frames.length - 1)));
    const mine = frames.slice(from, to + 1).flatMap((f) => f.clerks.filter((c) => c.id === clerk).map((c) => ({ f, c })));
    const pull = mine.find(({ c }) => c.via);
    const idle = mine.filter(({ c }) => c.mood === 'stall').length > mine.length / 2;
    return { clerk, rule: idle ? 'passing' : rule, from: pull ? pulledFrom(pull.f, pull.c) : null };
  });
  return { frames, lines, by, clear: clean && lines.length > 1 };
}

/** 長的句子多留一點時間 */
const WEIGHT: Record<Line['rule'], number> = { chase: 1, ahead: 1.1, passing: 1.2, shy: 1.4, flank: 1.6 };
/** 每一句從哪裡講到哪裡（0～1） */
export function spans(lines: readonly { rule: Line['rule'] }[]): [number, number][] {
  const all = lines.reduce((n, l) => n + WEIGHT[l.rule], 0);
  let at = 0;
  return lines.map((l) => [at, (at += WEIGHT[l.rule] / all)]);
}
/** 重播到 k（0～1）時講到第幾句 */
export const lineAt = (tape: Tape, k: number) => Math.max(0, spans(tape.lines).findIndex(([, to]) => to > Math.min(k, 0.999)));
