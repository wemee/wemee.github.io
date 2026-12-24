// @vitest-environment node
import { existsSync, globSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { charsIn } from '../../scripts/fonts/cmap';
import { FONTS, rangeOf } from '../../scripts/fonts/table';

describe('字體子集', () => {
  it.each(FONTS)('$out 沒有漏字。紅了就是文案改過：npm run fonts', ({ out, text }) => {
    const have = charsIn(out);
    expect([...new Set(text())].filter((c) => c > ' ' && !have.has(c)).join('')).toBe('');
  });

  it('寫了 unicode-range 的，範圍和檔案裡的字一樣', () => {
    for (const { out, rangeIn } of FONTS) if (rangeIn) expect(new Set(rangeOf(rangeIn, out.split('/').at(-1)!)), out).toEqual(charsIn(out));
  });

  it('每一份 woff2 都在表裡，授權檔也在', () => {
    expect(FONTS.map((f) => f.out).sort()).toEqual(globSync('{public,src}/**/*.woff2').sort());
    for (const { licence } of FONTS) expect(existsSync(licence), licence).toBe(true);
  });
});
