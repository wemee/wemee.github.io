/** 每一格都要過的檢查。後面加的課不用自己寫這些。 */
import { existsSync, globSync, readFileSync } from 'node:fs';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { CellDef } from './live/cell';
import { PyError } from './live/cell';
import { cellRoot, fakeDom } from './live/fakeDom';
import { mountCell } from './live/mount';
import { plain } from './live/parse';
import { renderCode } from './live/render';
import { codeCells } from './notebook';

fakeDom();

const files = import.meta.glob<{ default: CellDef<any> }>(['./cells/*/*/*.ts', '!./cells/**/*.test.ts']);
/** 手機上那句話有兩行，扣掉 Out[3]: 大約放得下 38 個中文字寬 */
const width = (s: string) => [...s.replace(/`/g, '')].reduce((n, c) => n + (c > '\u2e7f' ? 1 : 0.56), 0);
const bare = (line: string) => line.replace(/\s+#.*$/, '').replace(/\s+/g, '');

describe.each(Object.keys(files))('%s', (file) => {
  const id = file.slice('./cells/'.length, -'.ts'.length);
  let def: CellDef<any>;
  beforeAll(async () => {
    def = (await files[file]()).default;
  });

  it('對得到一堂真的課', () => {
    expect(existsSync(`src/content/lab/${id}.md`), id).toBe(true);
  });

  it('問題、邀請都短到手機放得下', () => {
    expect(width(def.ask), def.ask).toBeLessThanOrEqual(24);
    expect(width(def.invite), def.invite).toBeLessThanOrEqual(38);
    // 邀請裡提到的程式碼要真的在上面找得到
    for (const [, quoted] of def.invite.matchAll(/`([^`]+)`/g)) expect(plain(def.code, def.params)).toContain(quoted);
  });

  it('程式碼夠短，而且至少一半的行在那本 notebook 裡', () => {
    const lines = plain(def.code, def.params).split('\n').filter((l) => l.trim());
    expect(lines.length).toBeLessThanOrEqual(12);
    const md = readFileSync(`src/content/lab/${id}.md`, 'utf8');
    const notebook = /^notebook:\s*["']?(.+?)["']?\s*$/m.exec(md)![1];
    const real = new Set(codeCells(notebook).join('\n').split('\n').map(bare));
    const found = lines.filter((l) => real.has(bare(l)));
    expect(found.length / lines.length, `在 notebook 裡找得到的只有：\n${found.join('\n')}`).toBeGreaterThanOrEqual(0.5);
  });

  it('每個參數推到底都不會壞（PyError 是故意的，不算）', () => {
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const cell = mountCell(cellRoot(renderCode(def.code, def.params)), def, { thumb: true });
    cell.destroy();
    // 直接叫 update，不必等動畫
    const root = cellRoot(renderCode(def.code, def.params));
    let update: (v: any, changed: any[]) => unknown = () => {};
    const said = new Set<string>();
    const run = (out: any) => {
      const say = out.say;
      out.say = (m: string | null) => (m && said.add(m), say(m));
      return (update = def.run(out));
    };
    const live = mountCell(root, { ...def, run }, {});
    const base = { ...live.values };
    const tries = Object.entries(def.params).flatMap(([name, p]: [string, any]) =>
      (p.kind === 'num' ? [p.stops[0], p.stops.at(-1)] : p.kind === 'pick' ? p.options : p.kind === 'text' ? ['', '中文測試'] : p.kind === 'call' ? [1, 2] : [true, false]).map((v: any) => [name, v] as const),
    );
    // 兩個兩個一起推：很多結論要動兩個地方才會出現
    for (const [a, x] of tries) {
      for (const [b, y] of tries) {
        try {
          update({ ...base, [a]: x, [b]: y }, [b]);
        } catch (e) {
          if (!(e instanceof PyError)) throw e;
        }
      }
    }
    live.destroy();
    for (const m of said) expect(width(m), `這句在手機上超過兩行：${m}`).toBeLessThanOrEqual(38);
  });
});

describe('課文', () => {
  it('沒有露出來的 Markdown 記號', async () => {
    const lessons = globSync('src/content/lab/**/*.md').sort();
    const md = await createMarkdownProcessor({ syntaxHighlight: false });
    expect(lessons).toHaveLength(80);
    const wrong: string[] = [];
    for (const f of lessons) {
      const { code } = await md.render(readFileSync(f, 'utf8').replace(/^---[\s\S]*?\n---\n/, '').replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, ''));
      const text = code.replace(/<pre[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>/g, '').replace(/<[^>]+>/g, '');
      // ** 緊跟在標點後面又接中文字，粗體不會生效，星號會直接印出來
      for (const [m] of text.matchAll(/.{0,12}(\*|`|__|\]\().{0,12}/g)) wrong.push(`${f}：${m}`);
    }
    expect(wrong).toEqual([]);
  });
});
