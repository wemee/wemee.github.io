// @vitest-environment node
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createHighlighter } from 'shiki';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.resolve(__dirname, '../../styles/themes/read.css'), 'utf8');
const [light, dark] = [/body\.read \{([\s\S]*?)\n\}/, /prefers-color-scheme: dark\) \{\s*body\.read \{([\s\S]*?)\n  \}/].map((re) => re.exec(css)![1]!);
const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map(([, k, v]) => [k, v]));
const modes = { 淺色: vars(light!), 深色: { ...vars(light!), ...vars(dark!) } } as Record<string, Record<string, string>>;

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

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

  it('41 篇程式碼用到的每一種 Shiki 顏色都換成了書上的墨', async () => {
    const dir = path.resolve(__dirname, '../../content/blog');
    const blocks = readdirSync(dir).flatMap((f) => [...readFileSync(path.join(dir, f), 'utf8').matchAll(/^```(\w*)\n([\s\S]*?)^```/gm)].map(([, lang, code]) => ({ lang: lang || 'text', code: code! })));
    expect(blocks.length).toBeGreaterThan(100);
    const hl = await createHighlighter({ themes: ['github-dark'], langs: [...new Set(blocks.map((b) => b.lang))] });
    const used = new Set<string>();
    for (const { lang, code } of blocks) for (const [, c] of hl.codeToHtml(code, { lang, theme: 'github-dark' }).matchAll(/<span style="color:(#[0-9A-F]{6})/g)) used.add(c!);
    const mapped = new Set([...css.matchAll(/style\*='(#[0-9A-F]{6})'/g)].map(([, c]) => c!));
    expect([...used].filter((c) => !mapped.has(c))).toEqual([]);
  }, 60_000);
});
