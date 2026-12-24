// 說明和讀數在手機上緊緊相鄰，任何一句多一個字都會折行壓上去。這裡把每一句都量過。
import { describe, expect, it } from 'vitest';
import page from '@/pages/physics/nbody.astro?raw';
import { everyLine } from './rehearsal';

/** 幾個字寬。中文字與全形標點剛好一格，數字和小數點抓寬一點 */
const wide = (text: string) => [...text].reduce((sum, c) => sum + (c === ' ' ? 0.35 : c < '\u2000' ? 0.65 : 1), 0);

/** 直的手機上，說明那一欄有多寬、兩種字多大。規則跟 nbody.astro 與 shell.css 的一樣 */
const phone = (w: number) => ({ column: w - 2 * Math.min(40, Math.max(16, w * 0.03)), main: Math.min(26, Math.max(22, w * 0.065)), sub: 17 });

describe('說明', () => {
  const lines = everyLine();

  it('彩排真的走過各種狀況', () => {
    const all = lines.map((line) => line.main + line.sub).join('\n');
    expect(lines.length).toBeGreaterThan(300);
    for (const part of ['第四顆', '還走在同一條路上', '撐了 38.9 秒', '沒分成兩條路', '沒有兩個走同一條路', '先用我的手', '沒人陪它亂', '十六顆', '月亮貼著行星']) expect(all).toContain(part);
  });

  it('只是甩遠、還會回來的，不說從此就穩了：它後面可能又裂開', () => {
    const far = lines.filter((line) => line.main.startsWith('甩遠一顆'));
    expect(far.length).toBeGreaterThan(0);
    for (const line of far) expect(line.main + line.sub).not.toMatch(/就不亂了|怎麼繞都穩/);
    expect(lines.some((line) => line.main === '甩掉一顆，就不亂了。' && line.sub.includes('怎麼繞都穩'))).toBe(true);
  });

  it('360 到 412 寬的手機上，每一句都只有一行', () => {
    for (const w of [360, 375, 390, 412]) {
      const { column, main, sub } = phone(w);
      const over = (text: string, size: number) => wide(text) * size > column;
      const folded = lines.flatMap((line) => [...(over(line.main, main) ? [line.main] : []), ...(over(line.sub, sub) ? [line.sub] : [])]);
      expect([...new Set(folded)], `${w} 寬`).toEqual([]);
    }
  });

  it('上面量的字級，跟頁面上寫的一樣', () => {
    const portrait = page.slice(page.indexOf('@media (max-aspect-ratio: 4 / 5)'));
    expect(portrait).toMatch(/\.main \{[^}]*font-size: clamp\(22px, 6\.5vw, 26px\)/);
    expect(portrait).toMatch(/\.sub \{ font-size: 17px; \}/);
  });
});
