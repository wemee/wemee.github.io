/** 暗房裡講的話。放在一起才看得出語氣一不一樣，也才測得到每一種情形都有話講。 */
import { striped, stripes, type Setup } from './optics';

export type Kind = 'both' | 'watched' | 'single' | 'none';

export const kindOf = (s: Setup): Kind => (!s.left && !s.right ? 'none' : s.left !== s.right ? 'single' : s.watched ? 'watched' : 'both');

export const ASK: Record<Kind, string> = {
  both: '兩條縫，一顆一顆打。\n底片哪裡會亮？',
  watched: '這次記下它走哪條。\n底片哪裡會亮？',
  single: '只剩一條縫。\n底片哪裡會亮？',
  none: '兩條都蓋住了。',
};

export const LABEL: Record<Exclude<Kind, 'none'>, string> = { both: '兩條都開', watched: '記下走哪條', single: '遮掉一條' };

/** 邊打邊講。數到幾顆換哪一句 */
export function aside(count: number, s: Setup): string {
  if (count < 8) return `第 ${Math.max(1, count)} 顆。落在哪裡，事先沒有人知道。`;
  if (count < 60) return `${count} 顆，看不出規律。`;
  if (count < 400) return striped(s) ? `${count} 顆。好像……有點什麼。` : `${count} 顆。`;
  return '一樣是一顆一顆，只是打得比較快。';
}

export interface Result {
  setup: Setup;
  /** 塗到的地方接到幾成；沒塗是 null */
  hit: number | null;
  /** 塗了多大面積 */
  area: number;
  /** 塗了幾塊 */
  bands: number;
  /** 0 閉著眼睛塗、1 最好 */
  skill: number;
}

export function verdict({ setup, hit, bands, skill }: Result): string {
  const kind = kindOf(setup);
  if (kind === 'none') return '什麼都沒有。光也沒有那麼神。';
  if (kind === 'single') return '遮掉一條，光少了一半。可是剛才全黑的地方亮了：多開一條縫，反而比較暗。';
  if (kind === 'watched') return '條紋不見了，剩一大團。燈一樣、縫一樣，只差它走哪條被記了下來。';
  const n = stripes(setup);
  if (hit === null) return `${n} 條。每一顆都是亂落的，沒有誰在排隊。`;
  if (skill > 0.7) return `${n} 條，你幾乎全押中。以前看過吧？`;
  if (bands === 2) return `你塗 2 條，因為縫有 2 條。它長了 ${n} 條。`;
  if (bands === 1) return `你塗了一塊。它長成 ${n} 條，中間還有全黑的。`;
  return `你塗了 ${bands} 塊，它長了 ${n} 條。`;
}

/** 押得準不準，用同一枝蠟的兩個極端來比 */
export const tally = (hit: number, area: number, top: number) =>
  `塗到的地方接到 ${Math.round(hit * 100)}% 的光。閉著眼睛塗是 ${Math.round(area * 100)}%，塗得最巧是 ${Math.round(top * 100)}%。`;

/** 接下來做什麼：繩子上還缺哪一張，手上這台現在是哪一種 */
export function next(hung: ReadonlySet<Kind>, now: Kind): string {
  if (now === 'none') return '把鐵片拉開再打。';
  if (!hung.has('both')) return '縫都打開、燈關掉，再打一張來比。';
  if (!hung.has('watched')) return `再打一張：${now === 'single' ? '鐵片拉開，' : ''}把「走哪條縫」扳到「記下」。`;
  if (!hung.has('single')) return '再打一張：把其中一條縫的鐵片推過去。';
  return '三張都有了，晾在下面。';
}
