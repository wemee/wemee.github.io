import { describe, expect, it } from 'vitest';
import { render } from './tex';

const tex = (s: string) => render(s, { output: 'html' });

describe('公式', () => {
  it('String.raw 寫的都排得出來，part 連得到', () => {
    const html = tex(String.raw`\p{m}{\frac{a}{b}} \times \begin{bmatrix} 1 & 0 \\ 0 & 1 \end{bmatrix} \neq \nabla \beta \rightarrow \vec{v}`);
    expect(html).toContain('data-part="m"');
    expect(html).toContain('mfrac');
  });
  it('雙引號被 Astro 吃掉反斜線的，直接報錯而且說得出是哪一個', () => {
    expect(() => tex('w \times h')).toThrow('\\times');
    expect(() => tex('\frac{1}{2}')).toThrow('\\frac');
    expect(() => tex('\begin{bmatrix} 1 \\ 0 \\end{bmatrix}')).toThrow('\\begin');
    expect(() => tex('\nabla f')).toThrow('\\nabla');
    expect(() => tex('a \neq b')).toThrow('\\neq');
    expect(() => tex('a \rightarrow b')).toThrow('\\rightarrow');
  });
  it('真的換行、縮排沒事', () => {
    expect(() => tex('a +\n  b')).not.toThrow();
    expect(() => tex('a +\nb')).not.toThrow();
    expect(() => tex('a +\r\n\tb')).not.toThrow();
  });
});
