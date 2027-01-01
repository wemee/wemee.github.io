/** 被攔下那一段的重播：剪哪幾秒、旁白依序講誰。純函式，畫面在 game.ts */
import { CLERKS } from './maps';
import { TICKS } from './rules';
import type { ClerkId, Order, PlayFrame } from './types';

/** 重播最快放幾倍速 */
export const SLOW = 0.62;
/** 最多倒回幾秒 */
export const BACK = 6;
/** 短於這麼多秒，看不出他們在瞄什麼 */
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
  /** 夠不夠清楚，值得第一次就放給人看：至少講得出兩個人、而且不是全都在顧攤 */
  clear: boolean;
}

/** 線頭那一格站著誰：resting 的人也算，拉線只看位置 */
function pulledFrom(frame: PlayFrame, id: ClerkId): ClerkId | null {
  const from = frame.clerks.find((c) => c.id === id)!.via?.from;
  if (!from) return null;
  let best: ClerkId | null = null;
  let least = 1;
  for (const c of frame.clerks) {
    const far = Math.hypot(c.x - from.x, c.y - from.y);
    if (c.id !== id && far < least) [best, least] = [c.id, far];
  }
  return best;
}

/** log 是這條命從站好到被攔下的每一步，最後一格就是被攔下的那一格 */
export function cutTape(log: readonly PlayFrame[]): Tape | null {
  const last = log[log.length - 1];
  const by = last?.caughtBy;
  if (!by) return null;
  const recent = log.slice(-BACK * TICKS);
  // 顧攤、殺價的時候他們瞄的不是你：最好從真的開始追的那一刻剪起；太短就連顧攤那段一起放，旁白照實說他在顧攤
  const since = (busy: (f: PlayFrame) => boolean) => recent.slice(recent.findLastIndex(busy) + 1);
  const reel = [since((f) => !!f.resting || f.haggle > 0), since((f) => f.haggle > 0)].find((part) => part.length >= LEAST * TICKS);
  const moodAt = (f: PlayFrame, id: ClerkId) => f.clerks.find((c) => c.id === id)!.mood;
  let cast = CLERKS.filter((id) => id !== by && (moodAt(last, id) === 'work' || moodAt(last, id) === 'stall'));
  for (;;) {
    const rules = [...cast, by].map((id) => ({ clerk: id, rule: last.clerks.find((c) => c.id === id)!.order as Line['rule'] }));
    // 人少就剪短一點，一句話不要撐十秒
    const frames = (reel ?? recent).slice(-Math.round(Math.min(BACK, 1.6 + 1.1 * rules.length) * TICKS));
    const turns = spans(rules).map((span) => span.map((k) => Math.floor(k * (frames.length - 1))));
    // 講到他的時候他還沒走出來，就不要講他
    const late = cast.find((_, i) => !['work', 'stall'].includes(moodAt(frames[(turns[i][0] + turns[i][1]) >> 1], cast[i])));
    if (late) {
      cast = cast.filter((id) => id !== late);
      continue;
    }
    const lines = rules.map(({ clerk, rule }, i): Line => {
      const mid = frames[(turns[i][0] + turns[i][1]) >> 1];
      const pull = [...frames.slice(turns[i][0]), ...frames].find((f) => f.clerks.some((c) => c.id === clerk && c.via));
      return { clerk, rule: moodAt(mid, clerk) === 'stall' ? 'passing' : rule, from: pull ? pulledFrom(pull, clerk) : null };
    });
    return { frames, lines, by, clear: !!reel && lines.length > 1 && lines.some((l) => l.rule !== 'passing') };
  }
}

/** 長的句子多留一點時間 */
const WEIGHT: Record<Line['rule'], number> = { chase: 1, ahead: 1.1, passing: 1.2, shy: 1.4, flank: 1.6 };
/** 每一句從哪裡講到哪裡（0～1） */
export function spans(lines: readonly { rule: Line['rule'] }[]): [number, number][] {
  const all = lines.reduce((n, l) => n + WEIGHT[l.rule], 0);
  let at = 0;
  return lines.map((l) => [at, (at += WEIGHT[l.rule] / all)]);
}
/** 份量 1 的一句最少要留幾秒，不然唸不完 */
const READ = 1.45;
/** 放一遍要幾秒：剪到的那段太短時再放慢一點，字才唸得完 */
export const playTime = (tape: Tape) =>
  Math.max((tape.frames.length - 1) / TICKS / SLOW, tape.lines.reduce((n, l) => n + WEIGHT[l.rule], 0) * READ);
/** 重播到 k（0～1）時講到第幾句 */
export const lineAt = (tape: Tape, k: number) => Math.max(0, spans(tape.lines).findIndex(([, to]) => to > Math.min(k, 0.999)));
