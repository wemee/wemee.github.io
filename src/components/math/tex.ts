/**
 * Formula 和 Tex 共用的排版。
 *
 * Astro 會把 tex="…" 裡的 \f \t \n \b \r \v 當成跳脫字元：\frac 剩下 rac、\times 剩下 imes、矩陣的 \begin 和 \\ 都壞掉，
 * 而且 KaTeX 照樣排得出來，不會報錯。所以一律寫 tex={String.raw`\frac{a}{b}`}，寫錯就在建置時停下來講清楚。
 */
import katex from 'katex';

const EATEN: Record<string, string> = { '\f': 'f', '\t': 't', '\b': 'b', '\v': 'v', '\r': 'r', '\n': 'n' };
// 真的換行、縮排不算：換行後面要接 \n 開頭的指令名，tab 不能在行首
const LOST = /([\f\b\v]|\r(?!\n)|(?<=[^\n\t])\t|^\t|\n(?=abla|eq|ot|mid|exists|earrow|warrow|onumber|olimits|[eiu](?![a-z])))([a-z]+)/i;

export function render(tex: string, options: { displayMode?: boolean; output: 'html' | 'htmlAndMathml' }): string {
  const lost = LOST.exec(tex);
  if (lost) {
    const name = `\\${EATEN[lost[1]]}${lost[2]}`;
    throw new Error(`公式裡的 ${name} 被 Astro 當成跳脫字元吃掉了。寫成 {String.raw\`…${name}…\`}，不要用雙引號`);
  }
  return katex.renderToString(tex, {
    ...options,
    throwOnError: true,
    strict: false,
    trust: ({ command }) => command === '\\htmlData',
    macros: { '\\p': '\\htmlData{part=#1}{#2}' },
  });
}
