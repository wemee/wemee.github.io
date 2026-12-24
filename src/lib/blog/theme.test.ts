// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createHighlighter } from 'shiki';
import { describe, expect, it } from 'vitest';
import { contrast, inkOn } from './ink';
import { volumes } from './volumes';

const css = readFileSync(path.resolve(__dirname, '../../styles/themes/read.css'), 'utf8');
const [light, dark] = [/body\.read \{([\s\S]*?)\n\}/, /prefers-color-scheme: dark\) \{\s*body\.read \{([\s\S]*?)\n  \}/].map((re) => re.exec(css)![1]!);
const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map(([, k, v]) => [k, v]));
const modes = { 淺色: vars(light!), 深色: { ...vars(light!), ...vars(dark!) } } as Record<string, Record<string, string>>;

describe('書頁的配色', () => {
  for (const [name, v] of Object.entries(modes)) {
    it(`${name}：字與底的對比至少 4.5`, () => {
      const pairs: [string, string][] = [
        ...['ink', 'soft', 'red'].map((k): [string, string] => [k, 'paper']),
        ...['ink', 'soft', 'code-key', 'code-value', 'code-string', 'code-name', 'code-param', 'code-note'].map((k): [string, string] => [k, 'tint']),
        ['mark-ink', 'mark'], ['shell-foot-ink', 'shell-foot-bg'],
      ];
      for (const [fg, bg] of pairs) expect(contrast(v[fg]!, v[bg]!), `${fg} 在 ${bg} 上`).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('每一卷的書背，淺色與深色都讀得到字', () => {
    // 深色模式把整本書（連字）調暗一點，調多少直接讀元件裡的數字
    const shelf = readFileSync(path.resolve(__dirname, '../../components/read/Shelf.astro'), 'utf8');
    const dim = Number(/filter: brightness\(([\d.]+)\)/.exec(shelf)![1]);
    const darker = (hex: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * dim).toString(16).padStart(2, '0')).join('');
    for (const { title, color } of volumes) {
      const ink = inkOn(color);
      expect(contrast(ink, color), `${title} 淺色`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(darker(ink), darker(color)), `${title} 深色`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('文章裡的程式碼用到的每一種 Shiki 顏色都換成了書上的墨', async () => {
    const dir = path.resolve(__dirname, '../../content/blog');
    const texts = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), 'utf8'));
    const blocks = texts.flatMap((t) => [...t.matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map(([, lang, code]) => ({ lang: lang || 'text', code: code! })));
    // 每一段程式碼都有抓到：``` 一開一關，成對
    expect(blocks.length).toBe(texts.join('\n').match(/^```/gm)!.length / 2);
    const hl = await createHighlighter({ themes: ['github-dark'], langs: [...new Set(blocks.map((b) => b.lang))] });
    const used = new Set<string>();
    for (const { lang, code } of blocks) for (const [, c] of hl.codeToHtml(code, { lang, theme: 'github-dark' }).matchAll(/<span style="color:(#[0-9A-F]{6})/g)) used.add(c!);
    const mapped = new Set([...css.matchAll(/style\*='(#[0-9A-F]{6})'/g)].map(([, c]) => c!));
    expect([...used].filter((c) => !mapped.has(c))).toEqual([]);
  }, 60_000);
});
