import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { typeset } from './html';
import { countWords, minutesOf } from './minutes';
import { breakable, phrases, splitTitle, wordBreaks } from './title';
import { TOPICS, topicsOf } from './topics';
import { cn, volumeOf, volumes } from './volumes';

const DIR = path.resolve(__dirname, '../../content/blog');
const posts = readdirSync(DIR).filter((f) => f.endsWith('.md')).map((f) => {
  const [, front, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(path.join(DIR, f), 'utf8'))!;
  return {
    slug: f.replace(/\.md$/, ''),
    title: JSON.parse(/^title: (.*)$/m.exec(front!)![1]!) as string,
    tags: JSON.parse(/^tags: (.*)$/m.exec(front!)![1]!) as string[],
    body: body!,
  };
});

describe('標題', () => {
  it('拆開之後接回去一字不差', () => {
    for (const { title } of posts) {
      const { lead, main, colon, sub } = splitTitle(title);
      expect(lead + main + colon + sub).toBe(title);
      expect(main.trim()).not.toBe('');
      for (const part of [main, sub].filter(Boolean)) expect(phrases(part).join('')).toBe(part);
    }
  });

  it('換行點只加在詞與詞之間，拿掉就是原文，屬性不碰', () => {
    for (const { title } of posts) expect(breakable(title).replaceAll('<wbr>', '').replaceAll('&amp;', '&')).toBe(title);
    expect(breakable('為什麼高速公路會無故塞車？')).toMatch(/塞車？$/);
    expect(breakable('怎麼讓「自動出兵」變得有得玩')).toContain('「自動出兵」');
    expect(breakable('為什麼 bounce=1 不等於完全彈性碰撞')).toContain('不等於<wbr>');
    expect(wordBreaks('<h2 id="參考資料與延伸閱讀">參考資料</h2>')).toBe('<h2 id="參考資料與延伸閱讀">參考<wbr>資料</h2>');
  });

  it('卷名、主標、副標各就各位', () => {
    expect(splitTitle('跟 AI Agent 一起寫程式(四):怎麼收尾——驗證、review、何時自己接手')).toEqual({
      lead: '跟 AI Agent 一起寫程式(四):', main: '怎麼收尾', colon: '', sub: '——驗證、review、何時自己接手',
    });
    expect(splitTitle('[AI 演進史 Part 1] 從 SVM 到 AlphaGo：我的 AI 覺醒之路')).toEqual({
      lead: '[AI 演進史 Part 1] ', main: '從 SVM 到 AlphaGo', colon: '：', sub: '我的 AI 覺醒之路',
    });
    expect(splitTitle('為什麼高速公路會無故塞車？用 JavaScript 模擬交通流體力學').main).toBe('為什麼高速公路會無故塞車？');
    expect(splitTitle('當年我們拼命避免廣播風暴，Meshtastic 卻選擇擁抱它').sub).toBe('');
  });
});

describe('卷', () => {
  it('每一篇都存在，而且只屬於一卷', () => {
    const slugs = volumes.flatMap((v) => v.slugs);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.filter((s) => !posts.some((p) => p.slug === s))).toEqual([]);
    expect(volumeOf('astro-migration')).toBeUndefined();
  });

  it('標題自己寫了第幾篇的，順序要對得上', () => {
    for (const v of volumes) {
      v.slugs.forEach((slug, i) => {
        const { lead } = splitTitle(posts.find((p) => p.slug === slug)!.title);
        const marks = [cn(i + 1), `Part ${i + 1}`, '上下'[i]!];
        if (lead) expect(marks.some((m) => lead.includes(m)), slug).toBe(true);
      });
    }
  });
});

describe('主題', () => {
  it('每一篇至少歸得到一個主題，每個主題也都有文章', () => {
    expect(posts.filter((p) => topicsOf(p.tags).length === 0).map((p) => [p.slug, p.tags])).toEqual([]);
    for (const t of TOPICS) expect(posts.filter((p) => topicsOf(p.tags).includes(t)).length, t).toBeGreaterThan(1);
  });
});

describe('字數', () => {
  it('程式碼與標記不算進字數', () => {
    expect(countWords('你好 world\n```ts\nconst a = 1;\nconst b = 2;\n```\n[連結](https://example.com)')).toEqual({ words: 5, codeLines: 2 });
    for (const p of posts) expect(minutesOf(p.body), p.slug).toBeGreaterThanOrEqual(1);
  });
});

describe('內文容器', () => {
  const html =
    '<p>前</p><pre class="astro-code github-dark" tabindex="0" data-language="typescript"><code><span class="line">a</span>\n<span class="line">b</span></code></pre>' +
    '<table><thead><tr><th>甲</th></tr></thead></table><p><img src="/a.webp" alt="圖"></p>';
  const out = typeset(html, () => ({ width: 10, height: 20 }));

  it('只在外面包，原本的標記都還在', () => {
    expect(out).toContain('data-lines="2"');
    expect(out).toContain('<span>TypeScript</span>');
    expect(out).toContain('<div class="table" role="region" aria-label="表格" tabindex="0"><table>');
    expect(out).toContain('<a class="plate" href="/a.webp"><img src="/a.webp" alt="圖" width="10" height="20"');
    const strip = (s: string) => s.replace(/<div class="code-head"[\s\S]*?<\/div>/g, '').replace(/<[^>]+>/g, '');
    expect(strip(out)).toBe(strip(html));
  });

  it('沒標語言的（目錄樹、ASCII 圖）不寫語言', () => {
    expect(typeset('<pre class="astro-code" data-language="plaintext"><code></code></pre>', () => undefined)).toContain('<span></span>');
  });
});
