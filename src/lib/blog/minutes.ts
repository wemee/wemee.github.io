/** 中文與英文字數（不含程式碼），書背厚度與閱讀時間用 */
export function countWords(markdown: string): { words: number; codeLines: number } {
  let codeLines = 0;
  const prose = markdown
    .replace(/```[\s\S]*?```/g, (block) => {
      codeLines += block.split('\n').length - 2;
      return '';
    })
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<[^>]+>|\]\([^)]*\)/g, ' ');
  const cjk = prose.match(/[\u3400-\u9fff]/g)?.length ?? 0;
  const latin = prose.match(/[A-Za-z0-9][\w.'-]*/g)?.length ?? 0;
  return { words: cjk + latin, codeLines };
}

/** 一分鐘 400 字；程式碼讀得慢，一分鐘 25 行 */
export function minutesOf(markdown: string): number {
  const { words, codeLines } = countWords(markdown);
  return Math.max(1, Math.round(words / 400 + codeLines / 25));
}
