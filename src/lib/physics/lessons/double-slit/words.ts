/** 暗房裡講的話。放在一起才看得出語氣一不一樣，也才測得到每一種情形都有話講。 */
import { cropped, HALF, single, striped, stripes, type Setup } from './optics';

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

/** 接下來要動的那個東西，機器上會亮起來 */
export function hint(hung: ReadonlySet<Kind>, now: Kind): 'watch' | 'lid' | '' {
  if (now === 'none') return 'lid';
  if (!hung.has('both')) return now === 'single' ? 'lid' : 'watch';
  if (!hung.has('watched')) return 'watch';
  return hung.has('single') ? '' : 'lid';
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
  /** 打這張之前，同一盞燈、同樣的縫已經打過哪幾種。沒打過的、旋鈕轉過的都不能拿來比 */
  seen: ReadonlySet<Kind>;
}

/** 沒有條紋的時候落成什麼樣子。縫很窄、波長很長的時候，光散得比底片還寬，看不出中間比較多 */
const lump = (s: Setup) => (single(HALF, s) > 0.3 ? '一大片' : '一大團');

export function verdict({ setup, hit, bands, skill, seen }: Result): string {
  const kind = kindOf(setup);
  if (kind === 'none') return '什麼都沒有。光也沒有那麼神。';
  if (kind === 'single') return seen.has('both')
    ? '遮掉一條，光少了一半。可是剛才全黑的地方亮了：多開一條縫，反而比較暗。'
    : `遮掉一條，光只剩一半，落成${lump(setup)}。先記住它的長相。`;
  if (kind === 'watched') return seen.has('both')
    ? `條紋不見了，剩${lump(setup)}。燈一樣、縫一樣，只差它走哪條被記了下來。`
    : `${lump(setup) === '一大團' ? '一大團，中間最多。很合理對吧？' : '散成一大片，沒有條紋。'}先記住它的長相。`;
  return grown(stripes(setup), hit, bands, skill, seen) + (cropped(setup) ? '左右兩邊還各切到一條，底片不夠寬。' : '');
}

/** 長出 n 條的時候 */
function grown(n: number, hit: number | null, bands: number, skill: number, seen: ReadonlySet<Kind>): string {
  // 第一次打出條紋，而且手上已經有一團可以比
  if (!seen.has('both') && seen.has('single')) return `${n} 條，中間夾著全黑的。只開一條的時候那裡是亮的：多開一條縫，反而比較暗。`;
  if (!seen.has('both') && seen.has('watched')) return `長出 ${n} 條。燈一樣、縫一樣，只差這次沒有記下它走哪條。`;
  if (hit === null) return `${n} 條。每一顆都是亂落的，沒有誰在排隊。`;
  // 只塗正中央一條，押得再準也不能說「幾乎全押中」：旁邊還有好幾條沒塗到
  if (skill > 0.7 && bands >= 3 && bands >= n - 2) return `${n} 條，你幾乎全押中。以前看過吧？`;
  if (bands === 2) return `你塗 2 條，因為縫有 2 條。它長了 ${n} 條。`;
  // 橫著畫一道，或只點了幾下
  if (!bands) return `它長了 ${n} 條，都是直的，中間夾著全黑的。`;
  if (bands === 1) return `你塗了一塊。它長成 ${n} 條，中間還有全黑的。`;
  return `你塗了 ${bands} 塊，它長了 ${n} 條。`;
}

/**
 * 押得準不準，用同一枝蠟的兩個極端來比。
 * 「最巧」是照機率算的，押中幾成是真的打出來的，所以塗得最好的人有時候會比它還高一點
 */
export function tally(hit: number, area: number, top: number): string {
  const [got, blind, most] = [hit, area, top].map((v) => Math.round(v * 100));
  if (most - blind < 2) return `塗到的地方接到 ${got}% 的光。只塗這麼一點，看不出押得準不準。`;
  return `塗到的地方接到 ${got}% 的光。閉著眼睛塗是 ${blind}%，${got >= most ? '同樣多的蠟，沒有更巧的塗法了' : `塗得最巧是 ${most}%`}。`;
}

/** 接下來做什麼：繩子上還缺哪一張，手上這台現在是哪一種 */
export function next(hung: ReadonlySet<Kind>, now: Kind): string {
  if (now === 'none') return '把鐵片拉開再打。';
  if (!hung.has('both')) return now === 'watched' ? '把「走哪條縫」扳回「不記」，再打一張來比。' : '兩條縫都打開，再打一張來比。';
  if (!hung.has('watched')) return `再打一張：${now === 'single' ? '鐵片拉開，' : ''}把「走哪條縫」扳到「記下」。`;
  if (!hung.has('single')) return '再打一張：把其中一條縫的鐵片推過去。';
  return '三張都有了，晾在下面。';
}
