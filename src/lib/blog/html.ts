/**
 * 內文排版。markdown 轉出來的 HTML 只在「外面」包東西：程式碼、表格、圖片各加一層容器，
 * 小標題分好段、標出可以換行的位置，裡面的字一個都不動。在 build 時做，所以沒有 JavaScript 也是完整的，版面也不會跳。
 * 輸入都是 remark 與 Shiki 產生的，格式固定，用正規式就夠（blog.test.ts 拿每一篇驗過）。
 */

import { headingHtml } from './title';

const LANGUAGES: Record<string, string> = {
  typescript: 'TypeScript', javascript: 'JavaScript', js: 'JavaScript', tsx: 'TSX', python: 'Python',
  html: 'HTML', css: 'CSS', bash: 'Shell', astro: 'Astro', c: 'C', yaml: 'YAML',
};

/** 超過這麼多行的程式碼先收起來 */
export const LONG_CODE = 24;

export interface Size { width: number; height: number }

/** 圖還沒載入就先佔好位置：read.css 用這兩個數字算出它最後的大小（只寫 width: auto 的話，載入前高度是 0） */
export const holdPlace = ({ width, height }: Size): string => `--w:${width}px;--r:${(width / height).toFixed(4)}`;

/** 內文的第一張圖。和封面同一張的話，書名頁就不印封面，不然連著看兩次 */
export const firstImage = (html: string): string | undefined => /<img [^>]*?src="([^"]*)"/.exec(html)?.[1];

export function typeset(html: string, sizeOf: (src: string) => Size | undefined): string {
  return html
    .replace(/<pre class="astro-code[\s\S]*?<\/pre>/g, (pre) => {
      const lang = LANGUAGES[/data-language="([^"]*)"/.exec(pre)?.[1] ?? ''] ?? '';
      const lines = pre.match(/<span class="line"/g)?.length ?? 0;
      const long = lines > LONG_CODE;
      return (
        `<div class="code${long ? ' long' : ''}" data-lines="${lines}">` +
        `<div class="code-head" data-pagefind-ignore><span>${lang}</span></div>${pre}</div>`
      );
    })
    .replace(/(<h[23][^>]*>)([\s\S]*?)(<\/h[23]>)/g, (_, open: string, inner: string, close: string) => open + headingHtml(inner) + close)
    .replace(/<table>[\s\S]*?<\/table>/g, (table) => `<div class="table" role="region" aria-label="表格" tabindex="0">${table}</div>`)
    .replace(/<img ([^>]*)>/g, (img, attrs: string) => {
      const src = /src="([^"]*)"/.exec(attrs)?.[1] ?? '';
      const size = sizeOf(src);
      const dims = size ? ` width="${size.width}" height="${size.height}" style="${holdPlace(size)}"` : '';
      return `<a class="plate" href="${src}"><img ${attrs.replace(/\s*\/$/, '')}${dims} loading="lazy" decoding="async"></a>`;
    });
}
