/** 遊戲裡說的每一句話，和結算的檢討。畫面上方只有一行，一句最多 18 個全形字（手機 360 寬剛好放得下）。 */
import type { Level } from './ai';
import { ANSWER, INK, KEEP, KINDS, type Body, type Kind, type WarCore } from './core';

export const NAME: Record<Body, string> = { shield: '盾', bow: '弓', horse: '騎', general: '將' };
export const LEVEL_NAME: Record<Level, string> = { rookie: '新兵', veteran: '老將', wolf: '狼主' };

export const LINE = {
  demo: '先看電腦打。蓋一個印就換手。',
  demoWon: '示範到這裡。換人試試？',
  demoLost: '電腦也會輸。換人試試？',
  horse: '煙上寫著騎。騎兵怕盾。',
  bow: '煙上寫著弓。弓兵怕騎兵衝。',
  shield: '煙上寫著盾。走得慢，用弓磨。',
  read: '識破了。看對煙，這一印不用墨。',
  dense: '煙很濃，後面不只一隊。多蓋幾印。',
  foeGeneral: '對面主將親自來了。打倒他就贏。',
  rammed: '有一隊衝進城門了。城上的筆畫會變少。',
  grind: '磨墨要八秒，這段時間蓋不了印。',
  fire: '火不認人，自己人走進去也會燒。',
  dusk: '太陽斜了。守城的好處會一直變少。',
  night: '天黑，兩邊主將都出城。誰先倒誰輸。',
  bridge: '過橋了。壓著不退，對面就斷糧。',
  starve: '他們過橋了，城裡斷糧。推回去。',
  useFire: '有朱砂。直接在他們身上劃一筆。',
  useDrum: '把自己人圈起來，鼓就響了。',
  useGrind: '墨有剩。拿四滴去磨，以後來得快。',
  useGeneral: '可以派主將了。他一走，城上沒人放箭。',
  sureGeneral: '他一走，沒人放箭守門。再按一次出城。',
  notYet: '主將還在披甲。',
  hurt: '主將帶傷退回城裡。天黑前要打完。',
  spent: '主將受了傷，出不去。',
  busy: '還在磨墨，手沒空。',
  dry: '墨乾了，等一滴。',
  noFoe: '看不到人，沒得燒。',
  noOwn: '路上沒有自己人。',
  noRed: '朱砂不足。',
  rookie: '新兵反應慢。慢慢看煙。',
  veteran: '老將看煙只對一半，但他會放火。',
  wolf: '狼主十次看對七次，還會騙人。',
} as const;

export const misread = (kind: Kind): string => `煙寫${NAME[kind]}，該蓋${NAME[ANSWER[kind]]}。看錯了，墨不還。`;

/** 桌面上的數字用國字，和毛筆字才是一家人 */
const DIGITS = '零一二三四五六七八九';
export const han = (n: number): string => (n < 10 ? DIGITS[n] : `${n < 20 ? '' : DIGITS[Math.floor(n / 10)]}十${n % 10 ? DIGITS[n % 10] : ''}`);
export const brushClock = (t: number) => `${t >= 60 ? `${han(Math.floor(t / 60))}分` : ''}${han(Math.floor(t % 60))}秒`;
export const clock = (t: number) => `${Math.floor(t / 60)} 分 ${String(Math.floor(t % 60)).padStart(2, '0')} 秒`;

export interface Review {
  verdict: string;
  tally: string;
  read: string;
  /** 輸在哪裡。只講真的量到的事；贏了是空字串 */
  why: string;
}

export function review(core: WarCore, level: Level): Review {
  const [me, foe] = core.armies;
  const won = core.winner === 0;
  const count = (a: typeof me) => a.stamped.shield + a.stamped.bow + a.stamped.horse;
  // 最後幾秒才亮的煙來不及回，不算
  const told = me.calls.filter((c) => c.answer || c.t < core.t - 4);
  const right = told.filter((c) => c.answer === ANSWER[c.kind]);
  const all = told.length > 0 && right.length === told.length;
  return {
    verdict: core.why === 'general' ? (won ? '斬將' : '將亡') : won ? '破城' : '城破',
    tally: `${LEVEL_NAME[level]}，${clock(core.t)}。出兵 ${count(me)} 隊，磨墨 ${me.grind} 次。`,
    read: !told.length ? '這一局還沒看到煙。' : `煙說了 ${told.length} 次，你${all ? '每次都' : ''}識破${all ? '' : ` ${right.length} 次`}${right.length ? `，省下 ${right.length} 滴墨` : ''}。`,
    why: won ? '' : blame(core, told, right, count(me), count(foe)),
  };
}

/** 每一種可能的敗因都折算成「等於少了幾隊兵」，講損失最大的那一種 */
function blame(core: WarCore, told: WarCore['armies'][0]['calls'], right: typeof told, mine: number, theirs: number): string {
  const [me, foe] = core.armies;
  const reasons: [number, string][] = [];
  const add = (cost: number, text: string) => cost >= 1.5 && reasons.push([cost, text]);

  if (me.rode !== null) add(core.why === 'general' ? 99 : 4, `主將 ${clock(me.rode)} 就出城，${core.why === 'general' ? '他一倒，仗就輸了' : '之後城上沒人放箭'}。`);
  else if (core.why === 'general') add(3, '拖到天黑，主將只好出城單挑。白天要再多推幾步。');

  const wrong = told.filter((c) => c.answer && c.answer !== ANSWER[c.kind]);
  const missed = told.filter((c) => !c.answer);
  const worst = KINDS.map((k) => ({ k, n: wrong.filter((c) => c.kind === k).length })).sort((a, b) => b.n - a.n)[0];
  if (worst.n) add(wrong.length * 1.5, `有 ${wrong.length} 次看錯，最常錯在煙寫「${NAME[worst.k]}」，那時候該蓋${NAME[ANSWER[worst.k]]}。`);
  add(missed.length, `有 ${missed.length} 次煙亮了，八秒內沒有蓋印。`);

  const took = right.map((c) => c.took).sort((a, b) => a - b);
  const usual = took[took.length >> 1] ?? 0;
  if (usual > 3) add(right.length * Math.min(1, (usual - 2) / 4), `看得懂，但煙亮了通常要 ${usual.toFixed(1)} 秒才蓋印。騎兵六秒就到城下。`);

  if (foe.grind > me.grind) add(theirs - mine, `對面磨墨 ${foe.grind} 次、出了 ${theirs} 隊；你${me.grind ? `磨 ${me.grind} 次` : '沒磨墨'}，出了 ${mine} 隊。`);
  if (me.grind > foe.grind) add(theirs - mine, `你磨墨 ${me.grind} 次，花掉 ${INK.costs.slice(0, me.grind).reduce((a, b) => a + b, 0)} 滴，兵比對面少出 ${theirs - mine} 隊。`);
  add(me.spilt, `墨池滿了還在滴，白白流掉 ${Math.round(me.spilt)} 滴，等於少出 ${Math.round(me.spilt)} 隊。`);
  add(me.burnt / 200, `自己放的火燒到自己人，燒掉大約 ${Math.max(1, Math.round(me.burnt / 200))} 隊。`);
  const thick = told.filter((c) => c.size >= 3 && c.sent <= 1);
  add(thick.length * 1.5, `有 ${thick.length} 次煙很濃，後面跟著好幾隊，你只回了領頭那一隊。`);

  const top = reasons.sort((a, b) => b[0] - a[0])[0];
  if (top) return top[1];
  const left = Math.ceil(foe.keep / KEEP.ram);
  return left <= 5 ? `就差一點，對面的城只剩 ${Math.max(1, left)} 筆。` : `對面出了 ${theirs} 隊，你出了 ${mine} 隊。`;
}
