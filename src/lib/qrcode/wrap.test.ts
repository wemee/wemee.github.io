import { describe, expect, it } from 'vitest';
import { fitUrl, isUrlLike } from './wrap';

/** 每個字寬度不同的假字體，w 寬、i 和標點窄 */
const em = (text: string) => {
  const out = [0];
  for (const c of text) out.push(out.at(-1)! + (/[wmWM@]/.test(c) ? 0.8 : /[il./:?&=!,]/.test(c) ? 0.28 : /[^!-~]/.test(c) ? 1 : 0.55));
  return out;
};
const DESK = { width: 442, base: 54, oneLine: 18, sizes: [22, 18] };
const lay = (text: string, box = DESK) => {
  const { px, width, indent, starts } = fitUrl(text, em(text), box);
  return { px, width, indent, lines: starts.map((s, i) => text.slice(s, starts[i + 1])) };
};

describe('網址排版', () => {
  it('平常長度的網址縮字排成一行', () => {
    for (const url of ['https://a.tw', 'https://wemee.github.io/blog/', 'https://www.instagram.com/some.shop.tw/']) {
      const { px, lines } = lay(url);
      expect(lines).toEqual([url]);
      expect(px).toBeGreaterThanOrEqual(18);
      expect(px * em(url).at(-1)!).toBeLessThan(DESK.width);
    }
    expect(lay('https://a.tw').px).toBe(DESK.base);
  });

  it('一行放不下，就只在 / ? & 後面換行，網域完整', () => {
    for (const url of [
      'https://wemee.github.io/blog/2026/12/a-long-title-about-qr-code/?from=home',
      'https://www.example.com.tw/products/list?category=shoes&page=3&sort=price&size=27',
    ]) {
      const { lines } = lay(url);
      expect(lines.length).toBeGreaterThan(1);
      expect(lines.join('')).toBe(url);
      for (const line of lines.slice(0, -1)) expect(line).toMatch(/[/?&]$/);
    }
  });

  it('網域比一行還長，也只在點的後面換', () => {
    const { lines } = lay('https://a-very-long-subdomain-for-a-shop.branch-in-taipei.example.com.tw/menu/today/');
    for (const line of lines.slice(0, -1)) expect(line).toMatch(/[/?&.]$/);
  });

  it('有一段特別長，逼不得已才切開那一段；網域還是完整', () => {
    const url = `https://www.google.com/maps/place/${'x'.repeat(120)}/@25.03,121.56`;
    const { lines } = lay(url);
    expect(lines.join('')).toBe(url);
    expect(lines.some((l) => l.includes('www.google.com/'))).toBe(true);
  });

  it('欄位很窄、一定要切字時，不縮排，行數不多於滿寬硬排', () => {
    const url = 'https://www.google.com/maps/place/Taipei+101/@25.0339639,121.5644722,17z/data=!3m1!4b1!4m6!3m5!1s0x3442abb6da80a7ad:0xacc4d11dc963103c';
    const box = { width: 239, base: 43, oneLine: 18, sizes: [22, 20, 18] };
    const { px, indent, width, lines } = lay(url, box);
    expect(lines.join('')).toBe(url);
    expect(lines[0]).toBe('https://www.google.com/');
    expect(indent).toBe(0);
    expect(px).toBe(18);
    expect(lines.length).toBeLessThanOrEqual(Math.ceil((em(url).at(-1)! * px) / width) + 1);
  });

  it('量的時候差一點點，換行的位置也不變', () => {
    const url = 'https://www.example.com.tw/products/list?category=shoes&page=3&sort=price&size=27';
    const widths = em(url);
    const { px, width, indent, starts } = fitUrl(url, widths, DESK);
    // 照瀏覽器的規矩排一次：塞不下就換行
    for (const off of [-0.003, 0.003]) {
      const got = [0];
      for (let i = 1; i <= url.length; i++) {
        const room = got.length > 1 ? width - indent : width;
        if ((widths[i] - widths[got.at(-1)!]) * px * (1 + off) > room) got.push(i - 1);
      }
      expect(got).toEqual(starts);
    }
  });

  it('手機的寬度也一樣；上千字的不會卡住', () => {
    const phone = { width: 358, base: 30, oneLine: 18, sizes: [20, 18] };
    for (const line of lay('https://www.example.com.tw/products/list?category=shoes&page=3&sort=price&size=27', phone).lines.slice(0, -1)) expect(line).toMatch(/[/?&]$/);
    const huge = `https://example.com/${'a/b?c=d&'.repeat(250)}`;
    expect(lay(huge, phone).lines.join('')).toBe(huge);
  });

  it('只有整段都是網址才這樣排', () => {
    expect(isUrlLike('https://例子.tw/路徑')).toBe(true);
    expect(isUrlLike('www.example.com/abc')).toBe(true);
    for (const text of ['你好，挫屎勇', 'https://a.tw 這是我的店', 'hello']) expect(isUrlLike(text)).toBe(false);
  });
});
