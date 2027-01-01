/** 看穿的重播：剪哪幾秒、旁白依序講誰。被攔下的那一段，或整層最驚險的那一次。純函式，畫面在 game.ts */
import { CLERKS, FLOORS, gridOf } from './maps';
import { TICKS } from './rules';
import type { ClerkId, Order, PlayFrame } from './types';

/** 重播平常放幾倍速 */
export const SLOW = 0.62;
/** 最多倒回幾秒 */
export const BACK = 6;
/** 短於這麼多秒，看不出他們在瞄什麼 */
const LEAST = 2.4;
/** 差一點：那一刻之後再放這麼久，看得出你跑掉了 */
const AFTER = 0.8;
/** 多近才叫差一點（格）：人大約一格半寬，再加半秒的路 */
const CLOSE = 2.5;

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
  /** 沒抓到你的先講，抓到你（或差一點抓到你）的最後講 */
  lines: readonly Line[];
  by: ClerkId;
  /** 關鍵那一格是 frames 的第幾格：被攔下的就是最後一格，差一點的後面還有一小段 */
  moment: number;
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

/** log 是這條命從站好到現在的每一步；moment 是關鍵那一格，by 是那一格離你最近的人 */
function cut(log: readonly PlayFrame[], moment: number, by: ClerkId): Tape {
  const last = log[moment];
  const recent = log.slice(Math.max(0, moment + 1 - BACK * TICKS), moment + 1);
  const rest = log.slice(moment + 1);
  // 顧攤、殺價的時候他們瞄的不是你：最好從真的開始追的那一刻剪起；太短就連顧攤那段一起放，旁白照實說他在顧攤
  const since = (busy: (f: PlayFrame) => boolean) => recent.slice(recent.findLastIndex(busy) + 1);
  const reel = [since((f) => !!f.resting || f.haggle > 0), since((f) => f.haggle > 0)].find((part) => part.length >= LEAST * TICKS);
  const moodAt = (f: PlayFrame, id: ClerkId) => f.clerks.find((c) => c.id === id)!.mood;
  let cast = CLERKS.filter((id) => id !== by && (moodAt(last, id) === 'work' || moodAt(last, id) === 'stall'));
  for (;;) {
    const rules = [...cast, by].map((id) => ({ clerk: id, rule: last.clerks.find((c) => c.id === id)!.order as Line['rule'] }));
    // 人少就剪短一點，一句話不要撐十秒
    const part = (reel ?? recent).slice(-Math.round(Math.min(BACK, 1.6 + 1.1 * rules.length) * TICKS));
    const frames = [...part, ...rest];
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
    return { frames, lines, by, moment: part.length - 1, clear: !!reel && lines.length > 1 && lines.some((l) => l.rule !== 'passing') };
  }
}

/** 被攔下的那一段：log 的最後一格就是被攔下的那一格 */
export function cutTape(log: readonly PlayFrame[]): Tape | null {
  const by = log[log.length - 1]?.caughtBy;
  return by ? cut(log, log.length - 1, by) : null;
}

/** 正在追你的人裡最近的那個。殺價中、顧攤中的不算；遠追近閃的人靠近了是在躲你，也不算 */
function chaser(f: PlayFrame): { by: ClerkId; gap: number } | null {
  if (f.phase !== 'play' || f.haggle > 0) return null;
  const grid = gridOf(FLOORS.find((x) => x.id === f.scene)!);
  const me = grid.at(f.shopper.x, f.shopper.y);
  let best: { by: ClerkId; gap: number } | null = null;
  for (const c of f.clerks) {
    // 隔著一排櫃子看起來很近，走過來卻要繞一大圈，那種不算
    const gap = Math.max(Math.hypot(c.x - f.shopper.x, c.y - f.shopper.y), grid.walk(grid.at(c.x, c.y), me) - 1);
    if (c.mood === 'work' && c.order !== 'shy' && gap < (best?.gap ?? CLOSE)) best = { by: c.id, gap };
  }
  return best;
}

/** 邊玩邊留這一層最驚險的一次：追你的人離你最近、又讓你跑掉。只留一段，一路比下去 */
export class CloseCall {
  tape: Tape | null = null;
  private least = CLOSE;
  /** 眼前正在發生的這一次，過了 AFTER 秒還沒被攔下才算數 */
  private near: { by: ClerkId; gap: number; frame: PlayFrame } | null = null;

  /** 每走一步叫一次，log 同 cutTape */
  watch(log: readonly PlayFrame[]): void {
    const now = log[log.length - 1];
    const hit = chaser(now);
    if (hit && hit.gap < (this.near?.gap ?? this.least)) {
      this.near = { ...hit, frame: now };
      return;
    }
    if (!this.near || now.tick - this.near.frame.tick < AFTER * TICKS) return;
    const { by, gap, frame } = this.near;
    this.near = null;
    // 找不到那一格＝中間換了一條命；靠折價券或靠他回去顧攤脫身的，不是你自己閃掉的
    const moment = log.indexOf(frame);
    if (moment < 0 || now.phase !== 'play' || now.haggle > 0 || now.clerks.find((c) => c.id === by)?.mood !== 'work') return;
    const tape = cut(log, moment, by);
    // 被攔下的那一段沒得挑，這裡可以：至少兩個人真的在追、各瞄各的，「他們沒有商量」才有意思
    if (!tape.clear || tape.lines[tape.lines.length - 1].rule === 'passing' || tape.lines.filter((l) => l.rule !== 'passing').length < 2) return;
    this.tape = tape;
    this.least = gap;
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
/** 最長放幾秒：前後的字幕加起來，整段才不會超過 14 秒 */
const MOST = 9.6;
/** 放一遍要幾秒：剪到的那段太短時再放慢一點，字才唸得完 */
export const playTime = (tape: Tape) =>
  Math.max(Math.min(MOST, (tape.frames.length - 1) / TICKS / SLOW), tape.lines.reduce((n, l) => n + WEIGHT[l.rule], 0) * READ);
/** 重播到 k（0～1）時講到第幾句 */
export const lineAt = (tape: Tape, k: number) => Math.max(0, spans(tape.lines).findIndex(([, to]) => to > Math.min(k, 0.999)));
