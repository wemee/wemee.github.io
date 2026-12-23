import { describe, expect, it } from 'vitest';
import { dropFiller, reallyMatches } from './searchWords';

describe('搜尋用字', () => {
  it('拿掉單獨的虛詞，詞裡面的不動', () => {
    expect(dropFiller('量子的世界')).toBe('量子 世界');
    expect(dropFiller('目的地')).toBe('目的地');
    expect(dropFiller('matplotlib 的圖')).toBe('matplotlib 圖');
    expect(dropFiller('的')).toBe('');
  });

  it('只對到零星單字的不算', () => {
    const page = '這是一段很長的文章，日期寫在最後，紅色的出口在外面，class 的寫法見下方。';
    for (const q of ['紅燒牛肉麵', '阿里山 日出', '日出', '外星人 飛碟', '貓咪', 'asdf', 'xyzzy']) {
      expect(reallyMatches(q, page), q).toBe(false);
    }
  });

  it('真的有寫到的留著：整詞、打到一半、只有一個字、一半以上的詞', () => {
    expect(reallyMatches('量子 世界', '貝爾不等式與量子力學')).toBe(true);
    expect(reallyMatches('傅', '傅立葉畫畫')).toBe(true);
    expect(reallyMatches('熵', '熵與 KL 散度')).toBe(true);
    expect(reallyMatches('matplotl', 'Matplotlib 資料視覺化')).toBe(true);
    expect(reallyMatches('天氣預報', '查天氣的工具')).toBe(true);
    expect(reallyMatches('N 體', 'N 體運動模擬器')).toBe(true);
  });
});
