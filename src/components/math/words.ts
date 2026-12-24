/**
 * 標題、問句。中文換行會把一個詞從中間切開（微積分基／本定理），
 * 在可以斷的地方寫 |，放不下時就只從那裡折：「微積分|基本定理」。
 * 只要寫會斷壞的那幾個，一行放得下的不用管。樣式是 math.css 的 .word。
 */
export function words(text: string): string {
  const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  if (!safe.includes('|')) return safe;
  return safe
    .split('|')
    .map((s) => `${s.startsWith(' ') ? ' ' : ''}<span class="word">${s.trim()}</span>`)
    .join('');
}
