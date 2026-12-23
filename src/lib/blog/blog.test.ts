import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { typeset } from './html';
import { countWords, minutesOf } from './minutes';
import { breakable, chunks, headingHtml, phraseHtml, phrases, splitTitle } from './title';
import { TOPICS, topicsOf } from './topics';
import { cn, inReadingOrder, volumeOf, volumes } from './volumes';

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

describe('大字的換行', () => {
  const plain = (html: string) => html.replace(/<\/?span[^>]*>|<wbr>/g, '');
  const headings = posts.flatMap(({ slug, body }) =>
    [...body.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{2,3} (.+)$/gm)].map(([, text]) => ({
      slug,
      html: text!.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\*\*(.+)\*\*/, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>'),
    })));

  it('拿掉標籤就是原文，屬性不碰', () => {
    expect(headings.length).toBeGreaterThan(250);
    for (const { html, slug } of headings) expect(plain(headingHtml(html)), slug).toBe(html);
    for (const { title } of posts) for (const f of [breakable, phraseHtml]) expect(plain(f(title)).replaceAll('&amp;', '&')).toBe(title);
    expect(typeset('<h2 id="參考資料與延伸閱讀">參考資料</h2>', () => undefined)).toBe('<h2 id="參考資料與延伸閱讀"><span>參考<wbr>資料</span></h2>');
  });

  it('先在標點換行，編號、引號、括號跟著自己的那一段', () => {
    expect(phrases('四、它憑什麼敢丟掉路由層？因為瓶頸換了')).toEqual(['四、它憑什麼敢丟掉路由層？', '因為瓶頸換了']);
    expect(phrases('坑 3：GitHub Actions 觸發分支錯誤（最大的坑！）')).toEqual(['坑 3：', 'GitHub Actions 觸發分支錯誤', '（最大的坑！）']);
    expect(phrases('放手那端:什麼時候可以「給它全部權限,幹到底」')).toEqual(['放手那端:', '什麼時候可以「給它全部權限,幹到底」']);
    expect(phrases('1. 離散化動作空間 (Action Space Discretization)')).toEqual(['1. 離散化動作空間 ', '(Action Space Discretization)']);
    expect(phrases('比例 1:1 與 10,000 筆')).toHaveLength(1);
    expect(headingHtml('<strong>（內容農場，請正視）</strong>')).toBe('<strong><span>（內容農場，</span><span>請正視）</span></strong>');
    expect(headingHtml('1. 核心層 (<code>core/</code>)')).toBe('<span>1. 核心層 </span><span>(<code>core/</code>)</span>');
  });

  it('段裡面只在詞與詞之間折，技術詞、數字與虛詞不落單', () => {
    expect(chunks('它憑什麼敢丟掉路由層')).toEqual(['它憑什麼', '敢丟掉', '路由層']);
    expect(chunks('子代理與平行化')).toEqual(['子代理', '與平行化']);
    expect(breakable('不等於完全彈性碰撞')).toBe('不等於<wbr>完全<wbr>彈性碰撞');
    expect(breakable('怎麼讓「自動出兵」變得有得玩')).toContain('「自動出兵」');
    expect(breakable('所謂的「免費」與「在地端」')).toContain('<span class="keep">與「在地端」</span>');
    expect(breakable('用 2008 年的成績單')).toBe('<span class="keep">用 2008 年的</span><wbr>成績單');
    expect(breakable('選擇 Phaser 3')).toContain('<span class="keep">Phaser 3</span>');

    // 所有標題裡，沒有任何一處會折出單獨一個字的行，也不會用虛詞開頭
    const all = [...posts.map((p) => p.title), ...headings.map((h) => h.html.replace(/<[^>]+>/g, ''))];
    const pieces = all.flatMap((t) => t.match(/[\u4e00-\u9fff]{3,}/g) ?? []).map((run) => chunks(run).join('｜'));
    expect(pieces.filter((p) => /｜[的了嗎呢著]|(^|｜).(｜|$)/.test(p))).toEqual([]);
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

describe('翻到下一篇', () => {
  // 只看順序：檔名排序就當作日期排序，卷裡的篇章刻意打散
  const order = inReadingOrder(posts.map((p) => ({ id: p.slug })).reverse()).map((p) => p.id);

  it('41 篇各出現一次', () => {
    expect(order).toHaveLength(posts.length);
    expect(new Set(order).size).toBe(posts.length);
  });

  it('同一卷後面還有的，下一篇就是它；整理時歸在一起的卷也一樣', () => {
    for (const { slugs } of volumes) slugs.forEach((slug, i) => i && expect(order[order.indexOf(slugs[i - 1]!) + 1]).toBe(slug));
    expect(order[order.indexOf('stairs-ai-failure') + 1]).toBe('stairs-rl-success');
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
