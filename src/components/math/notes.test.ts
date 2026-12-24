/** 每一則有 id 的 <Note> 都要有程式叫 reveal。漏了畫面不會壞、建置也會過，只是那則筆記永遠不出現 */
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const pages = globSync('src/pages/math/**/*.astro').filter((f) => /<MathLayout\b/.test(readFileSync(f, 'utf8')));

const resolve = (from: string, spec: string): string | undefined => {
  if (!/^(@\/|\.)/.test(spec)) return;
  const base = spec.startsWith('@/') ? path.join('src', spec.slice(2)) : path.join(path.dirname(from), spec);
  return [base, `${base}.ts`, `${base}/index.ts`].find((f) => /\.(ts|astro)$/.test(f) && existsSync(f));
};

/** 這一頁用得到的程式：頁面自己，加上它一路 import 進來的（骨架不算，那裡只有 reveal 的定義） */
function codeOf(page: string): string {
  const seen = new Map<string, string>();
  const visit = (file: string) => {
    if (seen.has(file) || /^src\/(lib\/(math\/paper|kit)|components|layouts|data)\//.test(file)) return;
    const code = readFileSync(file, 'utf8');
    seen.set(file, code);
    for (const m of code.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const next = resolve(file, m[1]);
      if (next) visit(next);
    }
  };
  visit(page);
  return [...seen.values()].join('\n');
}

/** 一個 reveal(…) 叫得到哪幾則：'a'、好了 ? 'a' : 'b'、`${機器}-drag`；給變數的，別的地方要有那個 id 的字串 */
function reaches(arg: string, id: string, rest: string): boolean {
  const said = arg.replace(/[=!]==?\s*['"][^'"]*['"]/g, '');
  if (/^\w+$/.test(said)) return new RegExp(`['"\`]${id}['"\`]`).test(rest);
  return [...said.matchAll(/(['"`])(.*?)\1/g)].some(([, , s]) => new RegExp(`^${s.replace(/\$\{.*?\}/g, '\\w+')}$`).test(id));
}

describe('紙邊的筆記都會出現', () => {
  it('22 課都掃到了', () => expect(pages).toHaveLength(22));

  it.each(pages)('%s', (page) => {
    const code = codeOf(page);
    const notes = [...code.matchAll(/<Note\b[^>]*?\sid="([\w-]+)"/g)].map((m) => m[1]);
    const calls = [...code.matchAll(/\breveal\(([^)]*)\)/g)].map((m) => m[1].trim());
    const rest = code.replace(/<Note\b[^>]*>/g, '');
    expect(notes.length).toBeGreaterThan(0);
    expect(new Set(notes).size, '同一頁的 id 不能重複').toBe(notes.length);
    expect(notes.filter((id) => !calls.some((arg) => reaches(arg, id, rest))), '沒有人叫 reveal 的筆記').toEqual([]);
    // 反過來：叫了一則頁面上沒有的，多半是改名漏改
    expect(calls.filter((arg) => !notes.some((id) => reaches(arg, id, rest))), '頁面上沒有的筆記').toEqual([]);
  });
});
