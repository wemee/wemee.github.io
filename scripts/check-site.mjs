#!/usr/bin/env node
// 上線前的整站檢查，讀 dist/，在 `npm run build` 之後跑（npm run check:site）。
//
//   1. 舊網址一個都沒少（scripts/baseline-routes.txt，翻新前的完整清單）
//   2. 每頁有 title、description、canonical、存在的 og:image、恰好一個 h1
//   3. sitemap 不含轉址頁，列出的每一頁也都真的存在
//   4. 站內連結、圖片、script 都指得到檔案
//   5. 沒有連到別人借放的作品（yaya、fishbanks）
//   6. 看得見的文字沒有簡體字（程式碼區塊不查）
//   7. 站內頁面連結都帶尾斜線（只警告，不擋）：不帶的話正式站會多一次 301
//   8. public/works/ 的作品圖尺寸、格式、大小正確（有檔案才查）
//
// 不用 HTML parser：頁面都是自己產生的，正規式夠用，整支一秒內跑完。

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { imageMetadata } from 'astro/assets/utils';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(HERE, '..', 'dist');
const WORK_IMAGES = path.join(HERE, '..', 'public', 'works');
const SITE = 'https://wemee.github.io';

// 由別的 repo 發布到同網域的路徑，本站 dist 裡不會有
const EXTERNAL = ['/office-smash/'];

// 還沒翻新、先放過的頁與項目。做好了就把那一行刪掉——已經合格還留著會被提醒。
const LEGACY = {
  '/maze/': ['description', 'canonical', 'og:image'],
  '/tools/pikmin-t3/': ['description', 'canonical', 'og:image'],
  '/game/breakout/': ['h1'],
  '/game/stairs/': ['h1'],
};

// 簡體獨有字：OpenCC 簡轉繁字表裡、GB2312 有而 Big5 沒有的字，再加上 Big5 雖然有、
// 但台灣文章不會用到的「体、机、听…」。兩岸共用的字（后、里、松、台、面、只…）
// 單看字形分不出來，所以不在裡面。
const SIMPLIFIED = new Set(readFileSync(path.join(HERE, 'simplified-chars.txt'), 'utf8').trim() + '与优体儿听圣坏复宁异怀怜惊扑扰机构气洁种离网触赶');
// 剛好同形的日文漢字，是文章本來就要引用的術語
const JAPANESE = { '称': '公称' };

if (!existsSync(DIST)) {
  console.error('[check-site] 沒有 dist/，先跑 npm run build');
  process.exit(1);
}

const errors = [];
const notes = [];
const fail = (page, msg) => errors.push(`${page}  ${msg}`);

const isFile = (p) => existsSync(p) && statSync(p).isFile();
const fileCache = new Map();
/** 網址路徑在 GitHub Pages 上找得到檔案嗎：檔案本身、目錄的 index.html、或補 .html */
function served(url) {
  if (!fileCache.has(url)) {
    const p = path.join(DIST, decodeURIComponent(url));
    fileCache.set(url, isFile(p) || isFile(path.join(p, 'index.html')) || isFile(`${p}.html`));
  }
  return fileCache.get(url);
}

/** 不帶尾斜線、實際上是目錄的網址：正式站會先 301 到帶斜線的 */
const needsSlash = (url) =>
  !url.endsWith('/') && (EXTERNAL.includes(`${url}/`) || isFile(path.join(DIST, decodeURIComponent(url), 'index.html')));
/** 目的地 → 哪些頁這樣連 */
const noSlash = new Map();

const htmlFiles = readdirSync(DIST, { recursive: true })
  .filter((f) => f.endsWith('.html') && !f.startsWith('pagefind'))
  .sort();

/* ---- 1. 舊網址 ---- */
const baseline = readFileSync(path.join(HERE, 'baseline-routes.txt'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
for (const route of baseline) if (!isFile(path.join(DIST, route))) fail(route, '舊網址不見了');

/* ---- 逐頁 ---- */
const redirects = new Set();
const legacyLeft = new Map(Object.entries(LEGACY).map(([p, items]) => [p, new Set(items)]));
let pages = 0;

for (const file of htmlFiles) {
  const page = '/' + file.replace(/index\.html$/, '');
  const html = readFileSync(path.join(DIST, file), 'utf8');

  if (/^google[0-9a-f]+\.html$/.test(file)) continue;

  /* 4. 連結（轉址頁也要查，它的目的地更不能錯） */
  const markup = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b(?![^>]*\bsrc=)[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<(pre|code)\b[\s\S]*?<\/\1>/gi, ' ');
  for (const [, attr, raw] of markup.matchAll(/\s(href|src)="([^"]*)"/g)) {
    /* 5. 別人的作品 */
    if (/^(https?:\/\/wemee\.github\.io)?\/(yaya|fishbanks)\b|github\.com\/wemee\/(yaya|fishbanks)/i.test(raw)) fail(page, `連到別人的作品：${raw}`);
    const url = raw.replace(SITE, '').replaceAll('&amp;', '&');
    if (!url.startsWith('/') || url.startsWith('//')) continue;
    const target = url.replace(/[?#].*$/, '') || '/';
    if (attr === 'href' && needsSlash(target)) noSlash.set(target, (noSlash.get(target) ?? new Set()).add(page));
    if (EXTERNAL.some((p) => target.startsWith(p)) || target.startsWith('/pagefind/')) continue;
    if (!served(target)) fail(page, `${attr} 指到不存在的 ${target}`);
  }

  if (/http-equiv="refresh"/i.test(html)) {
    redirects.add(page);
    continue;
  }
  pages++;

  /* 2. SEO */
  const attrOf = (re) => re.exec(html)?.[1]?.trim();
  const problems = {
    title: attrOf(/<title>([\s\S]*?)<\/title>/) ? null : '沒有 title',
    description: attrOf(/<meta name="description" content="([^"]*)"/) ? null : '沒有 description',
    canonical: attrOf(/<link rel="canonical" href="([^"]*)"/) === SITE + page ? null : `canonical 不是 ${SITE}${page}`,
    'og:image': null,
    h1: null,
  };
  const og = attrOf(/<meta property="og:image" content="([^"]*)"/);
  if (!og) problems['og:image'] = '沒有 og:image';
  else if (og.startsWith(SITE) && !served(og.slice(SITE.length))) problems['og:image'] = `og:image 檔案不存在：${og}`;
  const h1 = (markup.match(/<h1[\s>]/g) ?? []).length;
  if (h1 !== 1) problems.h1 = `h1 有 ${h1} 個，要恰好 1 個`;

  for (const [key, msg] of Object.entries(problems)) {
    if (!msg) continue;
    if (legacyLeft.get(page)?.delete(key)) continue;
    fail(page, msg);
  }

  /* 6. 簡體字 */
  const text = markup.replace(/\s(?!(?:alt|title|aria-label|placeholder|content)=)[\w:-]+="[^"]*"/g, ' ');
  const found = new Map();
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (!SIMPLIFIED.has(ch) || found.has(ch)) continue;
    const near = text.slice(Math.max(0, i - 8), i + 9).replace(/\s+/g, ' ');
    if (JAPANESE[ch] && near.includes(JAPANESE[ch])) continue;
    found.set(ch, near);
  }
  // 「么」單獨出現可能是「么正矩陣」，要看前一個字
  const me = /.{0,6}[什怎那多要]么.{0,6}/.exec(text);
  if (me) found.set('么', me[0]);
  for (const [ch, near] of found) fail(page, `簡體字「${ch}」：…${near}…`);
}

for (const [page, left] of legacyLeft) {
  if (left.size) notes.push(`${page} 的 ${[...left].join('、')} 已經合格，可以從 LEGACY 刪掉`);
}

/* ---- 3. sitemap ---- */
const sitemap = readFileSync(path.join(DIST, 'sitemap-0.xml'), 'utf8');
for (const [, loc] of sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)) {
  const p = loc.slice(SITE.length);
  if (redirects.has(p) || redirects.has(`${p}/`)) fail(p, '轉址頁出現在 sitemap');
  else if (!served(p)) fail(p, 'sitemap 列了不存在的頁');
}

/* ---- 8. 作品圖 ---- */
const IMAGE_RULES = [
  { name: /-og\.jpg$/, format: 'jpg', width: 1200, height: 630, maxKB: 250 },
  { name: /\.webp$/, format: 'webp', width: 1200, height: 750 },
];
let images = 0;
for (const file of existsSync(WORK_IMAGES) ? readdirSync(WORK_IMAGES).sort() : []) {
  const rule = IMAGE_RULES.find((r) => r.name.test(file));
  if (!rule) continue;
  images++;
  const where = `public/works/${file}`;
  const data = readFileSync(path.join(WORK_IMAGES, file));
  try {
    const { format, width, height } = await imageMetadata(data);
    if (format !== rule.format) fail(where, `副檔名和內容不符，內容是 ${format}`);
    if (width !== rule.width || height !== rule.height) fail(where, `是 ${width}×${height}，要 ${rule.width}×${rule.height}`);
  } catch {
    fail(where, '讀不出圖片尺寸，檔案可能壞了');
  }
  if (rule.maxKB && data.length >= rule.maxKB * 1024) fail(where, `${Math.round(data.length / 1024)} KB，要小於 ${rule.maxKB} KB`);
}

/* ---- 7. 尾斜線 ---- */
if (noSlash.size) {
  console.warn(`[check-site] 警告：${noSlash.size} 個站內網址有連結沒帶尾斜線（正式站會多一次 301）：`);
  const rows = [...noSlash].sort((a, b) => b[1].size - a[1].size);
  for (const [target, from] of rows.slice(0, 20)) console.warn(`  ${target}  ← ${from.size} 頁，例如 ${[...from][0]}`);
  if (rows.length > 20) console.warn(`  …還有 ${rows.length - 20} 個`);
}

for (const n of notes) console.log(`[check-site] 提醒：${n}`);
if (errors.length) {
  console.error(`\n[check-site] 失敗，${errors.length} 個問題：\n`);
  for (const e of errors.slice(0, 80)) console.error(`  ${e}`);
  if (errors.length > 80) console.error(`  …還有 ${errors.length - 80} 個`);
  process.exit(1);
}
console.log(`[check-site] OK — ${pages} 頁、${redirects.size} 個轉址，舊網址 ${baseline.length} 個都在，作品圖 ${images} 張。`);
