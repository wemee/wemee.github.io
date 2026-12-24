/**
 * 頁面上會說的每一句話，除了收工時的結局（ending.ts）。
 *
 * 純函式：看現在的狀況回一句，不碰 DOM。這樣 rehearsal.ts 才能把每一種狀況走一遍，
 * 讓測試量每一句有多長。手機上一句只有一行的位置，折行就會壓到下面的讀數。
 */
import type { Line } from './ending';
import { HAND_MASS } from './Night';
import type { Target } from './targets';

/** 誰的手：使用者、自動示範、重播 */
export type Act = 'live' | 'demo' | 'replay';

/** 為什麼沒戲：太早甩到剩兩顆、根本沒亂起來、到最後都還走在同一條路上 */
export type Loan = 'spent' | 'calm' | 'stuck';

const LOANS: Record<Loan, string> = { spent: '你那次甩得太乾脆。', calm: '你那一下太輕了。', stuck: '你那次沒分成兩條路。' };

/** 現在演到哪。秒數都是「幾秒前發生的」，還沒發生就不給 */
export interface Moment {
  target: Pick<Target, 'id' | 'calm' | 'more'>;
  act: Act;
  /** 現在是一百個宇宙 */
  crowd: boolean;
  /** 用手指的，不是滑鼠 */
  touch: boolean;
  /** 正在倒帶，接下來是兩個還是一百個 */
  turning?: 'pair' | 'crowd';
  /** 使用者那次沒戲，借示範的手來演。這是為什麼沒戲 */
  loan?: Loan;
  /** 收工幾秒了，和那一刻定案的話 */
  ended?: { age: number; last: Line };
  open: number;
  /** 動手（伸手或丟星星） */
  hand?: number;
  split?: number;
  /** 太早甩到剩兩顆 */
  dull?: number;
  /** 真的不回來了，不是繞一大圈 */
  gone: boolean;
  spent: boolean;
  /** 兩個宇宙的路線，在畫面上看得出是兩條 */
  parted: boolean;
  /** 不是第一次看到裂開 */
  seen: boolean;
  /** 從動手到裂開幾秒；快轉過就不給，那不是看的人等的時間 */
  held?: number;
  /** 手現在多重 */
  mass: number;
  throwing: boolean;
  /** 這次拿起「丟一顆星」之後丟了幾顆 */
  thrown: number;
  count: number;
  slots: number;
  /** 這一晚總共會有幾顆星 */
  cast: number;
  rushing: boolean;
}

/** key 一樣就是同一句，不重新淡入 */
export interface Say extends Line {
  key: string;
}

const COUNTS = ['', '', '四', '六', '八', '十', '十二', '十四', '十六'];

/** 回 null 是先別說話 */
export function story(m: Moment): Say | null {
  const say = (key: string, main: string, sub = ''): Say => ({ key, main, sub });
  const untouched = m.hand === undefined;
  if (m.loan && (m.turning || m.open < 4.5)) {
    return say('loan', LOANS[m.loan], '一百個會長得差不多，先用我的手。');
  }
  if (m.turning) return say('rewind', '倒帶。', m.turning === 'crowd' ? '同一隻手，換一百個宇宙來。' : m.dull !== undefined ? '再來一次，輕一點。' : '');

  const again = m.touch ? '碰一下夜空，再戳一次。' : '點一下夜空，再戳一次。';
  if (m.crowd) {
    const key = m.cast > 2 ? '下面那排，是每個宇宙現在誰落單。' : '等著看會不會散。';
    if (m.ended) return m.ended.age < 7 ? say('100end', m.ended.last.main, m.ended.last.sub) : say('100next', m.ended.last.main, again);
    if (m.dull !== undefined) return say('100spent', '一百個都一樣。', '甩到剩兩顆，就不會亂了。');
    if (m.split === undefined) {
      if (m.open > 16) return say('100same', '一百個都一樣。', untouched ? '這一組本來就穩，差一根頭髮也沒關係。' : '這次推得太輕，還沒亂起來。');
      const main = untouched ? '同一個開場，一百個宇宙。' : '同一隻手，一百個宇宙。';
      return m.open < 4 && !m.loan ? say('100', main, '第一個和第一百個，開場只差一根頭髮。') : say('100key', main, key);
    }
    if (m.split < 3.5) return say('100open', '開始散開了。');
    return say('100wait', untouched ? '公式一樣，開場也幾乎一樣。' : '公式一樣，手也一樣。', key);
  }

  if (m.dull !== undefined) {
    if (m.dull < 0.8) return null;
    // 只是甩遠的還會回來，剩下兩顆也還被它拉著，過一會兒真的可能又裂開：不能說從此就穩了
    if (!m.gone) return say('early', '甩遠一顆，暫時不亂了。', `${m.count > 2 ? '剩兩顆互繞，' : ''}它要很久才會回來。`);
    return say('early', '甩掉一顆，就不亂了。', m.count > 2 ? '剩兩顆互繞，怎麼繞都穩。' : '剩一顆，沒人陪它亂。');
  }
  if (m.ended) {
    const { age, last } = m.ended;
    if (m.act === 'demo') return say('end', last.main, `${last.sub}等等叫一百個來。`);
    if (age < 6.5) return say('end', last.main, `${last.sub}${m.spent || !m.parted ? '再戳一次？' : '叫一百個來看看？'}`);
    if (age < 11.5 && m.parted && m.held !== undefined) return say('held', last.main, `從你動手算起，撐了 ${m.held.toFixed(1)} 秒。`);
    return say('next', last.main, again);
  }
  if (m.split !== undefined) {
    if (m.split < 2.4) return say('split', m.seen ? '裂開了。' : `等等，怎麼變${COUNTS[m.count]}顆？`);
    if (m.split < 6.4) return say('two', '這裡一直疊著兩個宇宙。', `開場只差一根頭髮，${untouched ? '其他一模一樣。' : m.act === 'demo' ? '手一模一樣。' : '你的手一模一樣。'}`);
    if (!m.parted) return say('sticky', '還走在同一條路上。', '再等一下。');
    return say('hair', '就差那一根頭髮。', untouched ? '公式一模一樣。' : '公式一樣，手也一樣。');
  }
  if (m.act === 'demo') return say('demo', '沒人要戳？那我先示範。');
  if (m.throwing && !m.thrown) return say('throw', '按住，往外拉，放手。', '按越久越重，拉越長越快。');
  const eight = m.target.id === 'eight';
  if (m.hand === undefined) return say(`calm-${m.target.id}`, m.target.calm, m.target.more ?? `把${m.touch ? '手指放上去' : '滑鼠移進去'}，你就是${eight ? '第四顆' : '下一顆'}。`);
  if (m.mass > 0.02) {
    if (m.mass > HAND_MASS * 1.5) return say('press', '按住，就有半顆星重。', '太重會把它們直接甩掉。');
    if (!m.throwing && m.hand < 3) return say('you', '你有五分之一顆星重。');
    return say('stir', '好，開始歪了。', '手拿開看看。');
  }
  if (eight && m.hand > 24) return say('strong', '居然撐住了。', '再戳一下？');
  if (m.rushing) return say('rush', '手拿開，也回不去了。', '快轉一下。');
  if (m.throwing) return m.count < m.slots ? say('thrown', '多一顆，更熱鬧。', '再丟？') : say('full', '夠了，八顆很多了。');
  return say('gone', '手拿開，也回不去了。');
}
