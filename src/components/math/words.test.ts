import { expect, it } from 'vitest';
import { words } from './words';

it('| 是可以折行的地方：每一段自己包一塊，字一個都不少', () => {
  expect(words('投影')).toBe('投影');
  expect(words('微積分|基本定理')).toBe('<span class="word">微積分</span><span class="word">基本定理</span>');
  const strip = (html: string) => html.replace(/<[^>]+>/g, '');
  expect(strip(words('公車平均| 10 分鐘一班，|你平均要等'))).toBe('公車平均 10 分鐘一班，你平均要等');
  expect(words('a < b & c')).toBe('a &lt; b &amp; c');
});
