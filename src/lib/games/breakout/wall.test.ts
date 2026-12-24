import { describe, expect, it } from 'vitest';
import { GLYPHS } from './glyphs';
import { buildWall, capText, cleanText, composeText, fitText, packMask, toGlyphs, unpackMask, type Mask } from './wall';
import { WEEKS } from './week';

const never = () => {
  throw new Error('主線的字應該都烤好了');
};
const mask = (...rows: string[]): Mask => ({ w: rows[0].length, h: rows.length, rows });

describe('cleanText：別人從網址塞進來的字', () => {
  it('最多八個字，頭尾空白拿掉', () => {
    expect(cleanText('  加班  ')).toBe('加班');
    expect(cleanText('一二三四五六七八九十')).toBe('一二三四五六七八');
    expect(cleanText('a'.repeat(5000))).toBe('a'.repeat(8));
  });
  it('看不見的、會弄亂排版的字元都不留', () => {
    expect(cleanText('加\u202e\u200b班\u0000\n')).toBe('加 班');
    expect(cleanText('加\u0301\u0302\u0303\u0304\u0305班')).toBe('加班');
    expect(cleanText(null)).toBe('');
    expect(cleanText('\u200b\u200b')).toBe('');
  });
  it('標籤就只是字', () => expect(cleanText('<b>加班</b>')).toBe('<b>加班</b'));
  it('不會把一個表情符號切成半個', () => expect(cleanText('😀'.repeat(9))).toBe('😀'.repeat(8)));
});

describe('capText：輸入框停在第八個字', () => {
  it('框裡留下的，就是牆上砌的', () => {
    for (const raw of ['monday meeting', '一二三四五六七八九十', '  我 不 想 上 班 了', '😀'.repeat(12), 'a\u0301'.repeat(12)]) {
      expect(cleanText(capText(raw))).toBe(cleanText(raw));
    }
    expect(capText('monday meeting')).toBe('monday m');
  });
  it('沒超過就一個字都不動，打到一半的空白也留著', () => {
    for (const raw of ['', '加班', 'monday ', ' 加班', '12345678']) expect(capText(raw)).toBe(raw);
  });
});

describe('buildWall：點陣 → 磚牆', () => {
  const words = [...new Set(WEEKS.flat().map((d) => d.word))];

  it('主線每個字都有烤好的點陣，打包再拆開不變', () => {
    for (const glyph of words.flatMap((w) => toGlyphs(w, GLYPHS, never))) {
      expect(glyph.h).toBe(20);
      expect(unpackMask(packMask(glyph))).toEqual(glyph);
    }
  });

  it.each(words)('「%s」每一格剛好一塊磚，磚長 1～4 格', (word) => {
    const m = composeText(toGlyphs(word, GLYPHS, never));
    const wall = buildWall(m);
    const covered = new Set<number>();
    wall.bricks.forEach((b, i) => {
      expect(b.w).toBeGreaterThanOrEqual(1);
      expect(b.w).toBeLessThanOrEqual(4);
      for (let x = b.x; x < b.x + b.w; x++) {
        expect(m.rows[b.y][x]).toBe('#');
        expect(wall.at[b.y * wall.cols + x]).toBe(i);
        covered.add(b.y * wall.cols + x);
      }
    });
    expect(covered.size).toBe(m.rows.join('').replaceAll('.', '').length);
  });

  it.each(words)('「%s」每一團磚都有釘子撐著，磚數好打', (word) => {
    const wall = buildWall(composeText(toGlyphs(word, GLYPHS, never)));
    expect(wall.bricks.length).toBeGreaterThan(90);
    expect(wall.bricks.length).toBeLessThan(200);
    const safe = new Set(wall.nails);
    for (const i of safe) for (const n of wall.links[i]) safe.add(n);
    expect(safe.size).toBe(wall.bricks.length);
  });

  it('上下兩排磚的縫錯開', () => {
    const wall = buildWall(mask('#'.repeat(24), '#'.repeat(24)));
    const seams = (y: number) => wall.bricks.filter((b) => b.y === y && b.x > 0).map((b) => b.x);
    expect(seams(0).filter((x) => seams(1).includes(x))).toEqual([]);
  });

  it('空的點陣是空的牆', () => expect(buildWall(mask('...', '...')).bricks).toEqual([]));
});

describe('fitText：排幾行', () => {
  const n = (count: number) => toGlyphs('加'.repeat(count), GLYPHS, never);
  it('桌機的寬牆一行就好', () => expect(fitText(n(3), 1075, 360).mask.h).toBe(20));
  it('手機三個字還是一行，八個字才拆行', () => {
    expect(fitText(n(3), 351, 304).mask.h).toBe(20);
    expect(fitText(n(8), 351, 304).mask.h).toBeGreaterThan(20);
  });
  it('永遠放得進框裡', () => {
    for (let count = 1; count <= 8; count++) {
      const { mask: m, cell } = fitText(n(count), 351, 304);
      expect(m.w * cell).toBeLessThanOrEqual(351.01);
      expect(m.h * cell).toBeLessThanOrEqual(304.01);
    }
  });
});
