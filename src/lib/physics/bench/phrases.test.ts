import { describe, expect, it } from 'vitest';
import { works } from '@/data/works';
import { phrases } from './phrases';

describe('標籤帶斷在哪', () => {
  it('短句只在標點後面斷', () => {
    expect(phrases('繩子放長四倍，擺卻沒有慢四倍。')).toEqual(['繩子放長四倍，', '擺卻沒有慢四倍。']);
    expect(phrases('繩長變四倍，擺一下要幾倍的時間？')).toEqual(['繩長變四倍，', '擺一下要幾倍的時間？']);
    expect(phrases('它說「不會。」我不信。')).toEqual(['它說「不會。」', '我不信。']);
  });

  it('一句太長才拆開，而且不拆散詞、標點不會跑到行首', () => {
    const parts = phrases('磁鐵加熱到某一個溫度整塊突然就不吸了，為什麼不是慢慢變弱？');
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.some((p) => p.endsWith('溫度'))).toBe(true);
    expect(parts.at(-1)).toMatch(/？$/);
  });

  it('句尾只剩一個字時跟著前面走', () => {
    expect(phrases('拿波去撞一道過不去的牆，量量看漏了多少過去。', 11)).toEqual(['拿波去撞一道', '過不去的牆，', '量量看漏了多少過去。']);
  });

  it('引號裡的話不拆開', () => {
    expect(phrases('自己轉偵測器的角度，把「答案早就決定好了」這個想法打破。', 11)).toEqual(['自己轉偵測器的角度，', '把「答案早就決定好了」', '這個', '想法', '打破。']);
  });

  it('全站的介紹拆開再接回去一個字都不少，每一段都不是孤字或標點開頭', () => {
    for (const { title, blurb } of works) {
      for (const text of [title, blurb]) {
        const parts = phrases(text, 6);
        expect(parts.join('')).toBe(text);
        for (const part of parts.slice(1)) expect(part).not.toMatch(/^[，。、！？；：…」』）》的了]/);
      }
    }
  });
});
