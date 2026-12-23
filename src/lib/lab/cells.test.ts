/** 每一格都要過的檢查。後面加的課不用自己寫這些。 */
import { existsSync, readFileSync } from 'node:fs';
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
    const live = mountCell(root, { ...def, run: (out: any) => (update = def.run(out)) }, {});
    const base = { ...live.values };
    for (const [name, p] of Object.entries(def.params) as [string, any][]) {
      const tries = p.kind === 'num' ? [p.stops[0], p.stops.at(-1)] : p.kind === 'pick' ? p.options : p.kind === 'text' ? ['', '中文測試'] : p.kind === 'call' ? [1, 2] : [true, false];
      for (const v of tries) {
        try {
          update({ ...base, [name]: v }, [name]);
        } catch (e) {
          if (!(e instanceof PyError)) throw e;
        }
      }
    }
    live.destroy();
  });
});
