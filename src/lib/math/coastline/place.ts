import { COAST } from './coast.data';
import { decode } from './codec';
import { tm2 } from './project';
import { simplify } from './simplify';
import { ringOf, type Pt, type Ring } from './walk';

/** 座標一律是公里，原點各自挪到島的附近，尺長、總長也都是公里 */
export interface Place {
  id: 'taiwan' | 'penghu';
  /** 句子裡怎麼叫它 */
  name: string;
  /** 小圖上的按鈕字 */
  short: string;
  ring: Ring;
  shore: Shore;
  others: Shore[];
  box: { x: [number, number]; y: [number, number] };
  /** 對半剪的每一把尺，由長到短 */
  rulers: number[];
  /** 兩腳規一開始站在第幾點 */
  start: number;
  /** 印在地圖上的字。sea 是大字，沒有就是小島、岬角 */
  labels: { text: string; at: Pt; sea?: boolean; side?: -1 | 1 }[];
  /** 對數圖直軸的下緣，上緣是它的 3.5 倍；兩座島同一種縮放，斜度才能直接比 */
  floor: number;
}

export const SHORTEST = 0.125;
const LEVELS = [0, 0.008, 0.03, 0.12, 0.4];
const CHUNK = 64;

interface Level {
  tolerance: number;
  points: readonly Pt[];
  chunks: { from: number; to: number; box: readonly [number, number, number, number] }[];
}

/** 一圈岸的畫法：遠看用簡化過的，近看只仔細畫看得到的那幾段 */
export class Shore {
  readonly levels: Level[];

  constructor(points: readonly Pt[]) {
    this.levels = LEVELS.map((tolerance) => {
      const pts = tolerance ? simplify(points, tolerance) : points;
      const chunks: Level['chunks'] = [];
      for (let from = 0; from < pts.length; from += CHUNK) {
        const to = Math.min(from + CHUNK, pts.length);
        const part = [...pts.slice(from, to), pts[to % pts.length]];
        const [xs, ys] = [part.map((p) => p[0]), part.map((p) => p[1])];
        chunks.push({ from, to, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
      }
      return { tolerance, points: pts, chunks };
    }).filter((l) => l.points.length > 3);
  }

  /** 把整圈加進目前的路徑。view 外面的一段只連頭尾，那條直線一定也在外面，塗色不會錯 */
  trace(g: Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo' | 'closePath'>, px: (p: Pt) => Pt, k: number, view: readonly [number, number, number, number]): void {
    const { points, chunks } = this.levels.findLast((l) => l.tolerance * k < 0.4)!;
    chunks.forEach(({ from, to, box }, c) => {
      const near = box[0] < view[2] && box[2] > view[0] && box[1] < view[3] && box[3] > view[1];
      for (let i = from; i < (near ? to : from + 1); i++) {
        const [x, y] = px(points[i]);
        if (c || i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
    });
    g.closePath();
  }
}

const nearest = (points: readonly Pt[], [x, y]: Pt): number => {
  let [best, at] = [Infinity, 0];
  points.forEach((p, i) => {
    const d = (p[0] - x) ** 2 + (p[1] - y) ** 2;
    if (d < best) [best, at] = [d, i];
  });
  return at;
};
export const closest = (place: Place, p: Pt): number => nearest(place.ring.points, p);

type Label = [text: string, lon: number, lat: number, kind?: 'sea' | -1 | 1];

function build(id: Place['id'], name: string, short: string, central: 119 | 121, start: readonly [number, number], rulers: number[], floor: number, labels: Label[]): Place {
  const [ox, oy] = tm2(start[0], start[1], central);
  const km = ([x, y]: Pt): Pt => [(x - ox) / 1000, (y - oy) / 1000];
  const points = decode(COAST[id].main).map(km);
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  return {
    id, name, short, rulers, floor,
    ring: ringOf(points),
    shore: new Shore(points),
    others: COAST[id].others.map((t) => new Shore(decode(t).map(km))),
    box: { x: [Math.min(...xs), Math.max(...xs)], y: [Math.min(...ys), Math.max(...ys)] },
    start: nearest(points, [0, 0]),
    labels: labels.map(([text, lon, lat, kind]) => ({ text, at: km(tm2(lon, lat, central)), sea: kind === 'sea', side: kind === -1 ? -1 : 1 })),
  };
}

const halves = (from: number): number[] => {
  const out = [];
  for (let r = from; r >= SHORTEST; r /= 2) out.push(r);
  return out;
};

export function loadPlaces(): Record<Place['id'], Place> {
  return {
    taiwan: build('taiwan', '台灣本島', '台灣', 121, [121.83, 25.13], halves(64), 500, [
      ['台灣海峽', 119.78, 24.12, 'sea'], ['太平洋', 121.95, 23.35, 'sea'],
      ['龜山島', 121.965, 24.842], ['綠島', 121.515, 22.662], ['蘭嶼', 121.605, 22.045], ['小琉球', 120.352, 22.34, -1],
    ]),
    penghu: build('penghu', '澎湖本島', '澎湖', 119, [119.55, 23.55], halves(4), 35, [
      ['西嶼', 119.502, 23.605, -1], ['白沙', 119.59, 23.652],
    ]),
  };
}
