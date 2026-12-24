/** 考完之後紙上寫什麼。分數是當場考的，評語看的是「這樣寫、這樣轉，算出來該有多少」，不讓手氣替它講話。 */
import { QUANTUM_LIMIT, SHEET_LIMIT } from './bell';

/** 塔畫到 80%，鈴就掛在那裡：小抄差一口氣，光子撞得到 */
export const BELL_AT = 0.8;
export const pct = (rate: number, digits = 1) => `${(rate * 100).toFixed(digits)}%`;

/** 有空格的小抄 */
export function blankWords(rate: number, blanks: number): string {
  const how = `空著的 ${blanks} 格是丟銅板填的`;
  if (rate === SHEET_LIMIT) return `${pct(rate)}。${how}，手氣再好也就到這裡。寫滿再考一次。`;
  return `${pct(rate)}。${how}。寫滿再考一次。`;
}

/** rate 考出來的、rates 四題各自的、should 這樣轉算出來該有的、first 鈴第一次響 */
export function photonWords(rate: number, rates: (number | null)[], should: number, first: boolean): string {
  const top = should > QUANTUM_LIMIT - 0.002;
  // 考得比天花板還高不是頂不住，是四百題不夠多
  const luck = rate > QUANTUM_LIMIT ? `多出來的是手氣，考久了會回到 ${pct(should)}。` : '';
  if (rate >= BELL_AT && first) {
    const mixed = rates.every((r) => r! > 0 && r! < 1);
    return `${pct(rate)}，鈴響了。${mixed ? '四題都有對有錯，' : ''}沒有哪一題整題送掉。沒有小抄寫得出這種成績。`;
  }
  if (rate >= BELL_AT && top) return `${pct(rate)}。轉到頂了，算出來就是 ${pct(should)}，再怎麼轉都不會更高。${luck || '光子也有它的天花板。'}`;
  if (should >= BELL_AT) return rate >= BELL_AT
    ? `${pct(rate)}，照樣敲得到。這樣轉算出來是 ${pct(should)}，還沒到頂。${luck}`
    : `${pct(rate)}，手氣差了點。這樣轉，算出來該有 ${pct(should)}，再考一次。`;
  // 差不到半分的，四百題分不出來
  if (should > SHEET_LIMIT + 0.005) return `${pct(rate)}。這樣轉算出來是 ${pct(should)}，贏過最好的小抄，可是${rate >= BELL_AT ? '這一下是手氣' : '還敲不到鈴'}。再轉轉看。`;
  return `${pct(rate)}。這樣轉算出來只有 ${pct(should)}，沒贏過最好的小抄。光子還是同一種，是角度挑得不好。`;
}
