/**
 * 街機廳的機台清單：一台一筆。順序就是從門口走進去的順序。
 *
 * 標題、一句話、顏色、網址都從 works.ts 來，這裡只寫「這台機器」的事。
 * works.ts 新增了玩的作品、這裡還沒有，也不會漏：會自動排在 play 最後面，用標準機台（見 lineup）。
 * 怎麼加一台、換畫面：README.md。
 */
import type { Work } from '@/data/works';
import type { ShapeName } from './cabinets';

export interface MachineSpec {
  /** works.ts 的 id */
  id: string;
  /** cabinets.ts 裡的外形 */
  shape: ShapeName;
  /** 投一次大概玩多久 */
  time: string;
  /** 佔多寬（公尺），含旁邊的雜物；鄰居會讓開 */
  width: number;
  /** 招牌與字幕用的字體，cabinets.ts 的 FONT */
  font: string;
  /** 主奏的聲部，tune.ts 的 PARTS */
  part: string;
  /** public/works/hall/<id>.mp4 的長寬；沒有短片就不寫，會用 public/works/<id>.webp */
  clip?: [number, number];
}

export const machines: MachineSpec[] = [
  { id: 'tasting', shape: 'tasting', time: '三張百元花完為止', width: 1.6, font: 'round', part: 'nibble', clip: [400, 300] },
  { id: 'breakout', shape: 'breakout', time: '一關 1 分鐘', width: 1.25, font: 'sans', part: 'bricks', clip: [480, 340] },
  { id: 'oracle', shape: 'oracle', time: '問一題 10 秒', width: 1.3, font: 'kai', part: 'stone', clip: [400, 500] },
  { id: 'pachinko', shape: 'pachinko', time: '一年份，1 秒打完', width: 1.0, font: 'block', part: 'pins', clip: [420, 420] },
  { id: 'stairs', shape: 'stairs', time: '一趟 1 分鐘', width: 1.42, font: 'sans', part: 'truck', clip: [400, 520] },
  { id: 'tactics', shape: 'tactics', time: '每天一齣', width: 1.85, font: 'brush', part: 'gong', clip: [500, 400] },
  { id: 'tetris', shape: 'tetris', time: '一局 3 分鐘', width: 1.45, font: 'block', part: 'march', clip: [512, 320] },
  { id: 'tower-defense', shape: 'defense', time: '撐到蛋糕沒了', width: 1.5, font: 'hand', part: 'tiptoe', clip: [512, 272] },
  { id: 'snake', shape: 'snake', time: '接手就開始', width: 1.35, font: 'block', part: 'pluck', clip: [420, 420] },
  { id: 'office-smash', shape: 'office', time: '一局 60 秒', width: 1.75, font: 'sans', part: 'smash', clip: [440, 330] },
  { id: 'artillery', shape: 'artillery', time: '一關兩三發', width: 1.5, font: 'serif', part: 'shell', clip: [512, 256] },
  { id: 'warfront', shape: 'beacon', time: '一局 5 分鐘內', width: 2.05, font: 'brush', part: 'drum', clip: [512, 244] },
  { id: 'phaser-demo', shape: 'juice', time: '打十拳就懂', width: 1.6, font: 'block', part: 'chacha', clip: [504, 292] },
  { id: 'sudoku', shape: 'newspaper', time: '一杯大冰奶', width: 1.7, font: 'serif', part: 'pencil', clip: [480, 350] },
  { id: 'collision', shape: 'steel', time: '3 下到 3141592 下', width: 1.75, font: 'sans', part: 'clank', clip: [508, 288] },
  // 下面這幾台是從隔壁借來的：本來不算遊戲，但也玩得起來
  { id: 'maze', shape: 'faucet', time: '看 10 秒就放不下', width: 1.45, font: 'round', part: 'water', clip: [512, 256] },
  { id: 'pikmin-t3', shape: 'mushroom', time: '倒數到冒菇', width: 1.4, font: 'round', part: 'clock', clip: [480, 300] },
  { id: 'parking', shape: 'parking', time: '停車用的，不是遊戲', width: 1.3, font: 'sans', part: 'beep', clip: [480, 300] },
];

export interface Machine extends MachineSpec {
  title: string;
  blurb: string;
  href: string;
  color: string;
  /** 靜態畫面的網址；沒有就在螢幕貼一張紙條，說投幣就能玩 */
  poster?: string;
  video?: string;
  /** 是工具不是遊戲：「隨便一台」不會抽到它 */
  tool?: boolean;
}

/**
 * 把機台和作品對起來。`has` 用來問某個 public 路徑有沒有檔案（build 時才知道）。
 * 清單裡有、works.ts 已經拿掉的，直接略過；works.ts 有、清單沒有的，給它一台標準機台。
 */
export function lineup(works: Work[], has: (path: string) => boolean): Machine[] {
  const byId = new Map(works.map((w) => [w.id, w]));
  const known = new Set(machines.map((m) => m.id));
  const isPlay = (id: string) => byId.get(id)?.door === 'play';
  const fresh: MachineSpec[] = works
    .filter((w) => w.door === 'play' && !known.has(w.id))
    .map((w) => ({ id: w.id, shape: 'standard', time: '新來的', width: 1.05, font: 'block', part: 'pluck' }));
  const row = [...machines.filter((m) => isPlay(m.id)), ...fresh, ...machines.filter((m) => byId.has(m.id) && !isPlay(m.id))];
  return row.map((spec) => {
    const { title, blurb, href, color, door } = byId.get(spec.id)!;
    const still = [`/works/hall/${spec.id}.webp`, `/works/${spec.id}.webp`].find(has);
    const video = `/works/hall/${spec.id}.mp4`;
    return { ...spec, title, blurb, href, color, poster: still, video: spec.clip && has(video) ? video : undefined, tool: door === 'use' || undefined };
  });
}
