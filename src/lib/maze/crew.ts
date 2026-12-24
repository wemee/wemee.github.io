/** 十個挖洞的：名字、挖法、認法，還有實測的平均。畫面上講的個性都要過 crew.test.ts。 */
import type { DiggerId } from './diggers';
import type { Traits } from './maze';

export interface Digger {
  id: DiggerId;
  /** 綽號，講它的脾氣 */
  name: string;
  /** 演算法的名字 */
  algorithm: string;
  /** 它怎麼挖 */
  how: string;
  /** 挖出來長什麼樣子 */
  look: string;
  /** 猜題時的認法，接在「認法：」後面 */
  tell: string;
}

export const CREW: Digger[] = [
  { id: 'dfs', name: '一路鑽到底', algorithm: 'DFS 回溯法',
    how: '往沒挖過的地方一直鑽，鑽不動了，就退回上一個岔路再鑽。',
    look: '岔路很少，每條都長得要命。水倒下去要走半天。',
    tell: '路又長又彎，幾乎沒有小死路，水細細一條走很久。' },
  { id: 'prim', name: '哪有縫鑽哪裡', algorithm: '隨機 Prim',
    how: '挖好的洞，邊上所有的牆記成一份名單，每次隨便抽一面打掉。',
    look: '三格就有一格是死路，可是每條都很短，水一下就滿了。',
    tell: '到處都是短短的死路，水一下就滿，顏色一直都很淺。' },
  { id: 'division', name: '先挖大坑再砌牆', algorithm: '遞迴分割',
    how: '只有它是蓋牆的。一面牆把空地切成兩半，留一個洞，兩邊再各自切下去。',
    look: '牆又直又長。要過去，先找到那面大牆上的洞。',
    tell: '有好幾面從這頭直直拉到那頭的長牆，只留一個洞。' },
  { id: 'kruskal', name: '東敲敲西敲敲', algorithm: '隨機 Kruskal',
    how: '每面牆抽籤排隊。輪到的牆，兩邊本來不通才准打掉。',
    look: '全部碎碎的，直路最少，走兩步就要轉彎。',
    tell: '很碎、很平均，沒有哪個方向特別直。' },
  { id: 'wilson', name: '走錯當沒走過', algorithm: 'Wilson',
    how: '先在地上亂走，繞回自己走過的地方就把那一圈擦掉，碰到挖好的洞才真的動手。',
    look: '每一種可能的迷宮，被它挖出來的機會都一樣大。',
    tell: '很碎、很平均，沒有哪個方向特別直。' },
  { id: 'hunt-kill', name: '鑽到底再從頭找', algorithm: 'Hunt-and-Kill',
    how: '鑽到沒路，不退回去，改從最上面一排一排找，找到還沒挖的就接著鑽。',
    look: '十格不到一格是死路，十種裡最少。路長，但比 DFS 短一截。',
    tell: '小死路很少，像 DFS，但是水走得比 DFS 快。' },
  { id: 'eller', name: '一排挖完換一排', algorithm: 'Eller',
    how: '只記得眼前這一排哪幾格是通的，挖完就忘掉，所以可以一直往下挖不會停。',
    look: '它比較愛往下挖，六成的路是直的。',
    tell: '直的路明顯比橫的多，像下雨。' },
  { id: 'sidewinder', name: '只往右、只往上', algorithm: 'Sidewinder',
    how: '每一排往右挖一小段，再從那一段裡挑一格，往上打通。',
    look: '最上面整排是通的。不管從哪裡出發，都能一路往上走到那裡，不必往下繞。',
    tell: '最上面一整排是通的，沒有一道牆。' },
  { id: 'aldous', name: '喝醉了亂走', algorithm: 'Aldous-Broder',
    how: '閉著眼睛亂走，踩到沒挖過的就挖。最後那幾格，常常要找很久。',
    look: '挖出來和 Wilson 一樣公平，只是要多走三倍的路。',
    tell: '很碎、很平均，沒有哪個方向特別直。' },
  { id: 'growing', name: '看心情', algorithm: 'Growing Tree',
    how: '手上一份名單，每次挑一格接著挖。挑哪一格，它的脾氣就變成誰。',
    look: '永遠挑最新的，就是 DFS。每次隨便挑，就很像 Prim。',
    tell: '介在 DFS 和 Prim 中間：路不長不短，死路不多不少。' },
];

export const digger = (id: DiggerId) => CREW.find((d) => d.id === id)!;

/** 平均值用的迷宮大小與張數 */
export const SAMPLE = { size: 25, count: 2000 };

/** 每種各挖 2000 張 25×25 的平均。改了演算法要重算，crew.test.ts 會抓到對不上的。 */
export const AVERAGE: Record<DiggerId, Traits & { steps: number }> = {
  dfs: { deadEnds: 0.104, straight: 0.316, corner: 168, longest: 338, vertical: 0.5, wall: 0.34, steps: 1249 },
  prim: { deadEnds: 0.323, straight: 0.184, corner: 54, longest: 73, vertical: 0.5, wall: 0.32, steps: 624 },
  division: { deadEnds: 0.271, straight: 0.188, corner: 89, longest: 136, vertical: 0.5, wall: 0.76, steps: 577 },
  kruskal: { deadEnds: 0.303, straight: 0.166, corner: 75, longest: 108, vertical: 0.5, wall: 0.3, steps: 624 },
  wilson: { deadEnds: 0.291, straight: 0.177, corner: 79, longest: 122, vertical: 0.5, wall: 0.3, steps: 4598 },
  'hunt-kill': { deadEnds: 0.098, straight: 0.304, corner: 100, longest: 197, vertical: 0.5, wall: 0.37, steps: 660 },
  eller: { deadEnds: 0.281, straight: 0.233, corner: 80, longest: 123, vertical: 0.63, wall: 0.38, steps: 624 },
  sidewinder: { deadEnds: 0.274, straight: 0.238, corner: 60, longest: 105, vertical: 0.5, wall: 0.35, steps: 624 },
  aldous: { deadEnds: 0.291, straight: 0.177, corner: 79, longest: 123, vertical: 0.5, wall: 0.3, steps: 14160 },
  growing: { deadEnds: 0.224, straight: 0.224, corner: 73, longest: 112, vertical: 0.5, wall: 0.32, steps: 1249 },
};

/** Growing Tree 的滑桿從 0%（隨便挑）到 100%（挑最新的），每 10% 各挖 2000 張：[死路, 最長的路] */
const MOODS = [[0.278, 72], [0.285, 76], [0.281, 83], [0.267, 91], [0.247, 101], [AVERAGE.growing.deadEnds, AVERAGE.growing.longest], [0.201, 128], [0.178, 144], [0.154, 167], [0.13, 208], [0.104, 338]];

export function moodAverage(newest: number) {
  const i = Math.min(Math.floor(newest * 10), 9);
  const [deadEnds, longest] = [0, 1].map((k) => MOODS[i][k] + (MOODS[i + 1][k] - MOODS[i][k]) * (newest * 10 - i));
  return { deadEnds, longest: Math.round(longest), steps: AVERAGE.growing.steps };
}
