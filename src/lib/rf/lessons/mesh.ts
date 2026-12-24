/**
 * 第 6 站：山上這群人，和誰聽得到誰。
 *   const topo = topologyOf(PEOPLE);                  // 用真的地形一對一對算
 *   simulate(topo, { ...LONGFAST, mode: 'meshtastic' }, 7);
 * 傳訊息的規矩在 MeshSim.ts，這裡只有山上的人和「你自己排」那一段。
 */
import { LONGFAST, type Shout, type Topology } from '../MeshSim';
import { PLACES } from '../map/places';
import { distanceKm, link } from '../map/sight';
import type { Spot } from '../map/terrain';
import { noiseFloorDbm } from '../radio';

export interface Person extends Spot {
  name: string;
}

/** 0 號是你，最後一個是留守人。站的地方都在山徑上，隔得夠開才點得到 */
export const PEOPLE: Person[] = [
  { x: PLACES.you.x, y: PLACES.you.y, name: '你' },
  { x: PLACES.hut.x, y: PLACES.hut.y, name: '山屋管理員' },
  { x: PLACES.cliff.x, y: PLACES.cliff.y, name: '練回音的人' },
  { x: PLACES.forest.x, y: PLACES.forest.y, name: '採菇的阿姨' },
  { x: 7.83, y: 6.79, name: '剛出發就喘的人' },
  { x: 6.62, y: 2.18, name: '拍雲海的人' },
  { x: 6.08, y: 1.24, name: '帶三個便當的人' },
  { x: 5.88, y: 4.28, name: '膝蓋痛的大哥' },
  { x: 6.67, y: 5.67, name: '一直問還有多遠的人' },
  { x: 6.89, y: 6.21, name: '走錯路的人' },
  { x: 7.44, y: 6.72, name: '忘記帶水的人' },
  { x: 6.07, y: 3.65, name: '在找廁所的人' },
  { x: 6.56, y: 2.68, name: '放音樂的人' },
  { x: 5.92, y: 4.7, name: '跟樹講話的人' },
  { x: PLACES.trailhead.x, y: PLACES.trailhead.y, name: '留守人' },
];
/** 之後一次多來五個 */
export const EXTRA = ['剛睡醒的人', '迷路的狗的主人', '第一次爬山的人', '第一百次爬山的人', '穿拖鞋的人', '背電鍋上山的人', '唱山歌的人', '沿路撿垃圾的人', '拿錯背包的人', '想請假的人', '數台階的人', '帶了傘的人', '睡過頭的人', '鞋帶鬆了的人', '聞到湯味的人'];
export const HOPS = LONGFAST.hopLimit;
/** 山下回的那一句 */
export const REPLY = '收到。湯還熱著。';

/** 山上再多五個人，站在 spots 裡離別人夠遠的地方。留守人還是最後一個 */
export function moreOf(people: Person[], spots: Spot[], rnd: () => number = Math.random): Person[] {
  const all = people.slice(0, -1);
  const keeper = people[people.length - 1];
  const want = all.length + 5;
  for (let guard = 0; all.length < want && guard < 4000; guard++) {
    const { x, y } = spots[Math.floor(rnd() * spots.length)];
    if (Math.min(...[...all, keeper].map((q) => distanceKm(q, { x, y }))) > (guard < 3000 ? 0.2 : 0.1)) all.push({ x, y, name: EXTRA[(all.length + 1 - PEOPLE.length) % EXTRA.length] });
  }
  return [...all, keeper];
}

const FLOOR = noiseFloorDbm(250_000, 6);
/** 誰聽得到誰。一對一對用 link() 算，不用覆蓋圖的格子 */
export function topologyOf(people: Spot[]): Topology {
  const snr = people.map(() => new Float64Array(people.length).fill(-Infinity));
  people.forEach((a, i) => {
    for (let j = i + 1; j < people.length; j++) {
      const l = link(a, people[j]);
      if (l.marginDb >= 0) snr[i][j] = snr[j][i] = l.rxPowerDbm - FLOOR;
    }
  });
  return { size: people.length, snr };
}

export const hears = (topo: Topology, from: number, to: number): boolean => topo.snr[from][to] > -Infinity;

/** 你排的時候：一次一個人講，沒有人會撞到。回傳那一次喊完的結果 */
export function relay(topo: Topology, from: number, has: ReadonlySet<number>, start: number, hop: number): Shout {
  const heard = [...topo.snr[from].keys()].filter((to) => hears(topo, from, to));
  return { from, start, end: start + LONGFAST.airtimeMs, hop, heard, fresh: heard.filter((to) => !has.has(to)), lost: [] };
}

/**
 * 手指按在畫面上的 tap，指的是誰。people 是每個人腳下的位置（px），r 是腳下圓牌的半徑。
 * 圓牌優先：提示叫人點圈，手機上下面那個人的頭會疊在上面那個人的圈上，按到圈就是圈的人。
 * 沒按在圈上才比誰站得近，腳下和身體中間都算；bonus 是讓誰幾 px（現在點得動的、剛剛點過的）。
 */
export function whoAt(people: { x: number; y: number }[], tap: { x: number; y: number }, r: number, bonus: (i: number) => number = () => 0): number {
  const from = (i: number, up: number, squash = 1) => Math.hypot(people[i].x - tap.x, (people[i].y - up - tap.y) / squash);
  const all = people.map((_, i) => i);
  const nearest = (list: number[], far: (i: number) => number, within: number) =>
    list.reduce<[number, number]>((best, i) => (far(i) < best[1] ? [i, far(i)] : best), [-1, within])[0];
  // 圓牌是壓扁的
  const plate = (list: number[]) => nearest(list, (i) => from(i, 0, 0.62), r * 1.6);
  const on = plate(all.filter((i) => bonus(i) > 0));
  if (on >= 0) return on;
  const other = plate(all);
  if (other >= 0) return other;
  return nearest(all, (i) => Math.min(from(i, 0), from(i, r * 2)) - bonus(i), 40);
}
