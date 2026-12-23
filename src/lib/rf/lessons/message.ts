/**
 * 訊息一個字一個字過來：那一瞬間收得到就聽到那個字，收不到就漏掉。
 * 整句重複播，要一口氣聽完一輪、一個字都沒漏，才算送到。
 */
import { MESSAGE } from '../map/story';

const WORDS = [...MESSAGE.replace('，', '')];
/** 逗號在第幾個字後面 */
const PAUSE = MESSAGE.indexOf('，');

export function createMessage(perWord = 0.26) {
  let heard: boolean[] = [];
  let clock = 0;
  let good = true;
  let streak = 0;
  return {
    /** marginDb ≥ 0 收得到。回傳 word：剛剛聽到（true）或漏掉（false）一個字；done：剛好聽完整句 */
    update(dt: number, marginDb: number): { word?: boolean; done: boolean } {
      good &&= marginDb >= 0;
      clock += dt;
      if (clock < perWord) return { done: false };
      clock -= perWord;
      if (heard.length === WORDS.length) heard = [];
      const word = good;
      heard.push(word);
      good = marginDb >= 0;
      streak = word ? streak + 1 : 0;
      // 從哪個字開始聽都可以，湊滿一輪就知道整句
      if (streak < WORDS.length) return { word, done: false };
      streak = 0;
      heard = WORDS.map(() => true);
      return { word, done: true };
    },
    /** 聽到的樣子，漏掉的字是沙沙聲 */
    get text(): string {
      return WORDS.map((w, i) => (i >= heard.length ? '＿' : heard[i] ? w : '沙') + (i === PAUSE - 1 ? '，' : '')).join('');
    },
    reset() {
      heard = [];
      clock = streak = 0;
      good = true;
    },
  };
}

export const WORD_COUNT = WORDS.length;
/** 前 n 個字 */
export const firstWords = (n: number): string => WORDS.map((w, i) => (i < n ? w : '＿') + (i === PAUSE - 1 ? '，' : '')).join('');
