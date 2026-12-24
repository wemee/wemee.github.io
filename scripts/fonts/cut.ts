/**
 * npm run fonts [檔名的一部分…]：照 table.ts 把字體子集重切一遍。
 * 來源字體放 node_modules/.cache/fonts，沒有就下載；切字用 fonttools（要有 uv）。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { charsIn } from './cmap';
import { FONTS, SOURCES, type Font, type Source } from './table';

const CACHE = 'node_modules/.cache/fonts';
const FONTTOOLS = 'fonttools[woff]==4.60.1';

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

async function fetchSource(name: string): Promise<string> {
  const { url, member, sha256: expected }: Source = SOURCES[name as keyof typeof SOURCES];
  const file = path.join(CACHE, `${name}.ttf`);
  if (existsSync(file) && sha256(readFileSync(file)) === expected) return file;
  mkdirSync(CACHE, { recursive: true });
  console.log(`下載 ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} 回 ${response.status}`);
  let data: Buffer = Buffer.from(await response.arrayBuffer());
  if (member) {
    const zip = path.join(CACHE, `${name}.zip`);
    writeFileSync(zip, data);
    data = execFileSync('unzip', ['-p', zip, member], { maxBuffer: 2 ** 28 });
    rmSync(zip);
  }
  if (sha256(data) !== expected) throw new Error(`${name} 和上次切的不是同一版（sha256 是 ${sha256(data)}）。看過字形沒變，再改 table.ts`);
  writeFileSync(file, data);
  return file;
}

/** 把 @font-face 裡的 unicode-range 換成這份真的有的字 */
function writeRange(css: string, out: string) {
  const codes = [...charsIn(out)].map((c) => c.codePointAt(0)!).sort((a, b) => a - b);
  const spans: [number, number][] = [];
  for (const c of codes) {
    const last = spans.at(-1);
    if (last && c === last[1] + 1) last[1] = c;
    else spans.push([c, c]);
  }
  const hex = (n: number) => n.toString(16).toUpperCase();
  const range = spans.map(([a, b]) => (a === b ? `U+${hex(a)}` : `U+${hex(a)}-${hex(b)}`)).join(', ');
  const text = readFileSync(css, 'utf8');
  const next = text.replace(/@font-face\s*\{[^}]*\}/g, (face) => (face.includes(path.basename(out)) ? face.replace(/unicode-range:[^;}]*/, `unicode-range: ${range}`) : face));
  if (next !== text) writeFileSync(css, next);
}

async function cut(font: Font) {
  let source = await fetchSource(font.from);
  if (font.wght) {
    const narrow = path.join(CACHE, `${font.from}-narrow.ttf`);
    execFileSync('uvx', ['-q', '--from', FONTTOOLS, 'fonttools', 'varLib.instancer', '-q', '--no-recalc-timestamp', source, `wght=${font.wght}`, '-o', narrow], { stdio: 'inherit' });
    source = narrow;
  }
  const wanted = path.join(tmpdir(), `wemee-font-${process.pid}.txt`);
  writeFileSync(wanted, [...new Set(font.text() + (font.maybe?.() ?? ''))].filter((c) => c >= ' ').sort().join(''));
  const before = existsSync(font.out) ? statSync(font.out).size : 0;
  execFileSync('uvx', ['-q', '--from', FONTTOOLS, 'pyftsubset', source, `--text-file=${wanted}`, '--flavor=woff2', `--layout-features=${font.features ?? ''}`, '--drop-tables+=FFTM', `--output-file=${font.out}`], { stdio: 'inherit' });
  if (font.rangeIn) writeRange(font.rangeIn, font.out);
  const have = charsIn(font.out);
  const missing = [...new Set(font.text())].filter((c) => c > ' ' && !have.has(c)).join('');
  console.log(`${font.out}  ${have.size} 字  ${(before / 1024).toFixed(1)} → ${(statSync(font.out).size / 1024).toFixed(1)} KB${missing ? `  這套字沒有：${missing}` : ''}`);
  return missing;
}

const only = process.argv.slice(2);
const chosen = FONTS.filter((f) => !only.length || only.some((name) => f.out.includes(name)));
if (!chosen.length) throw new Error(`沒有檔名含 ${only.join('、')} 的字體`);
let bad = false;
for (const font of chosen) if (await cut(font)) bad = true;
if (bad) {
  console.error('有字切不出來：把那個字換掉，或在 table.ts 換一套有它的字體。');
  process.exit(1);
}
