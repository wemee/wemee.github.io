/** 雙筆記錄器吐出來的那張紙寫什麼。只看當下量到的，不看「照理說應該」。 */
import type { NoLine, Act } from './coupled-oscillator.bench';
import type { Pair } from './coupled-oscillator';

export type Pick = 'red' | 'half' | 'blue';
const pct = (part: number) => `${Math.round(part * 100)}%`;

/** 紅線走到筆尖那一刻。share 是當下錶針的位置：0 全在紅的、1 全在藍的 */
export function betWords(pick: Pick | null, share: number): string {
  const [who, other] = share > 0.5 ? ['藍的', '紅的'] : ['紅的', '藍的'];
  const part = Math.max(share, 1 - share);
  if (part < 0.9) return `這條線上，${who}有 ${pct(part)} 的力氣，${other}還有 ${pct(1 - part)}。`;
  const all = `${other}停了，力氣全在${who}身上。`;
  if (!pick) return all;
  if (pick === 'half') return `不是一人一半。${all}`;
  return (pick === 'blue') === share > 0.5 ? `猜對了，而且是全部：${all}` : `早就不是它了。${all}`;
}

/** 紅線第二次走到筆尖：剛剛偷走的又還回來了。沒還乾淨就不說 */
export function backWords(share: number): string {
  if (Math.max(share, 1 - share) < 0.9) return '';
  return `現在又全部還給${share > 0.5 ? '藍的' : '紅的'}了。沒人攔，就一直偷來偷去。`;
}

/** 沒撐住。from 是兩顆各拉了多遠，moved 是傳出去幾成 */
export function lostWords(moved: number, early: boolean, from: Pair): string {
  const [less, more] = from.map(Math.abs).sort((a, b) => a - b);
  const tip = less < 0.08 ? '只拉一顆一定會被偷，另一顆也拉拉看。'
    : less / more < 0.8 ? '兩顆拉得不一樣遠，多的就會一直往少的那邊流。'
      : '只差一點點了，兩顆再拉得一樣遠一點。';
  return early ? `還沒撐到紅線，就被偷走三成。${tip}` : `撐到最後，還是溜走 ${pct(moved)}。${tip}`;
}

/** 放了手，可是沒有紅線會下來：說清楚為什麼，不要讓人乾等 */
export function noLineWords(why: NoLine, act: Act): string {
  if (why === 'both') return '這一題只拉一顆，才看得出是誰偷誰。兩顆都拉的，下一題再玩。';
  if (why === 'near') return '拉得太近，沒什麼力氣可以偷。拉遠一點再放。';
  return act === 'turn' ? '彈簧沒綁，兩條線本來就不胖不瘦。'
    : act === 'find' ? '彈簧沒綁，誰也碰不到誰，怎麼拉都偷不到，不算數。'
      : '彈簧沒綁，誰也碰不到誰，等再久都不會換手。';
}
