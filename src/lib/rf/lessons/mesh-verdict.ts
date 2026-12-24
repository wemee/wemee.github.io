/**
 * 訂了規矩喊一次之後，畫面上怎麼講評。只看那一場的流水帳，沒發生的事不說。
 *   verdictOf('meshtastic', topo, story, people)   // 「跟樹講話的人聽得很小聲，所以他先轉…」
 */
import type { MeshMode, Story, Topology } from '../MeshSim';
import { hears, HOPS, PEOPLE, type Person } from './mesh';

/** 一百以內的數字，數人頭用的念法（兩個人，不是二個人） */
export function count(n: number): string {
  const digit = '零一二三四五六七八九';
  if (n < 10) return n === 2 ? '兩' : digit[n];
  return `${n < 20 ? '' : digit[Math.floor(n / 10)]}十${n % 10 ? digit[n % 10] : ''}`;
}

/** crash 最後一棒撞掉｜clash 半路撞掉｜hops 次數用完｜near 轉的人喊得到的，本來就都聽過了｜quiet 該接的人都閉嘴了 */
export type Break = 'crash' | 'clash' | 'hops' | 'near' | 'quiet';

/** 沒送到的時候，斷在哪裡 */
export function brokeAt({ shouts, heardAt }: Story, goal = heardAt.length - 1): Break {
  if (shouts.some((s) => s.lost.includes(goal))) return 'crash';
  if (shouts.some((s) => s.lost.some((i) => heardAt[i] === Infinity))) return 'clash';
  if (shouts.some((s) => s.hop >= HOPS && s.fresh.length)) return 'hops';
  return shouts.slice(1).some((s) => s.fresh.length) ? 'quiet' : 'near';
}

export function verdictOf(mode: MeshMode, topo: Topology, story: Story, people: Person[]): string {
  const { shouts, heardAt } = story;
  const ok = heardAt[people.length - 1] < Infinity;
  if (mode === 'dedupe' || mode === 'naive') return ok ? '居然送到了。再喊一次看看，不會每次都這麼好運。' : '沒有規矩，就又撞成一團。';
  if (mode === 'queue' && ok) return `送到了。可是同一句話講了 ${shouts.length} 次，頻道被占了 ${(shouts.at(-1)!.end / 1000).toFixed(1)} 秒，別人都不用講話了。`;

  const first = shouts[1];
  const name = people[first.from].name;
  if (!ok) {
    const again = mode !== 'meshtastic' ? '' : people.length > PEOPLE.length ? '人越多，越容易這樣。' : '不常這樣，再喊一次。';
    const why: Record<Break, string> = {
      crash: `最後一棒撞在一起，留守人一個字都沒聽懂。${again}`,
      clash: `有人同時開口，夾在中間的人沒聽懂，就斷在那裡了。${again}`,
      hops: `轉滿${count(HOPS)}次了，後來才聽到的人不能再轉，山下還沒聽到。`,
      near:
        shouts.length > 2
          ? `先轉的${count(shouts.length - 1)}個人都離你太近，聽得到他們的人早就聽過了。${again}`
          : `${name}${again ? '搶先' : '先轉，大家就閉嘴了'}。可是他離你太近，聽得到他的人早就聽過了。${again}`,
      quiet: `${first.fresh.length ? `${name}先轉，多${count(first.fresh.length)}個人聽到。` : '傳到一半斷了。'}可是轉過的都喊不到留守人，剩下的又都閉嘴了。`,
    };
    return why[brokeAt(story)];
  }

  if (!first.fresh.length) return `${name}搶先，可是白轉一次，聽得到他的人早就聽過了。還好有人沒聽到他，接著轉才送到。`;
  if (mode === 'counter') return `${name}先轉，剛好站得夠遠，送到了。再喊幾次看看，先轉的人是抽籤抽的。`;
  const quieter = topo.snr[0].filter((v, i) => hears(topo, 0, i) && v < topo.snr[0][first.from]).length;
  if (quieter > 2) return `${name}聽得不算小聲，只是抽到好籤，搶先轉了。這次他站得夠遠，後面的人接得上。`;
  return `${name}聽得${quieter ? '很' : '最'}小聲，所以他先轉，這一轉就往山下推了一大段。其他人聽到，就不用再講了。`;
}
