/**
 * 一間房間的介面。五間各一個檔案，互相不認識；hall.ts 量好位置、把線遞進來，一間壞了不影響別間。
 * 桌機的線橫著走，手機的線直著往下掉，所以位置一律用 at(t) 問，不要自己假設方向。
 */
type G = CanvasRenderingContext2D;

export interface Room {
  /** CSS px */
  w: number;
  h: number;
  dpr: number;
  /** 手機：線從天花板往下 */
  tall: boolean;
  /** 線不動的時候在哪：橫的是 y，直的是 x */
  mid: number;
  /** 最遠可以拉幾 px */
  reach: number;
}

export interface Moment extends Room {
  g: G;
  dt: number;
  time: number;
  /** 線在房間裡 t（0 進門、1 出門）偏了多少，-1～1；往上（手機往左）是正的 */
  u(t: number): number;
  /** 這一刻剛流進迷宮幾成（0～1，1 是整座） */
  water: number;
  /** 使用者要求減少動態 */
  calm: boolean;
}

export interface Corner {
  /** 大小變了：重做不會動的那一層 */
  fit(room: Room): void;
  draw(m: Moment): void;
  /** 波峰剛經過正中間。force 0～1 */
  hit?(force: number): void;
}

export interface Spot { x: number; y: number }

/** 房間比平常（1280×800 的那一間）大多少，裡面的字和東西跟著長 */
export const grow = ({ w, h, tall }: Pick<Room, 'w' | 'h' | 'tall'>): number => (tall ? 1 : Math.min(Math.max(Math.min(h / 450, w / 232), 1), 1.6));

/** 線上 t 這一點的畫面座標 */
export const spot = (m: Moment, t: number, u = m.u(t)): Spot =>
  m.tall ? { x: m.mid - u * m.reach, y: t * m.h } : { x: t * m.w, y: m.mid - u * m.reach };

/** 把整條線描進目前的路徑 */
export function trace(g: G, m: Moment, from = 0, to = 1, step = 3): void {
  const long = m.tall ? m.h : m.w;
  const n = Math.max(2, Math.ceil(((to - from) * long) / step));
  for (let i = 0; i <= n; i++) {
    const p = spot(m, from + ((to - from) * i) / n);
    if (i) g.lineTo(p.x, p.y);
    else g.moveTo(p.x, p.y);
  }
}

/** 離屏的一層，座標一樣是 CSS px */
export function layer(room: Pick<Room, 'w' | 'h' | 'dpr'>, paint?: (g: G) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(room.w * room.dpr));
  canvas.height = Math.max(1, Math.round(room.h * room.dpr));
  const g = canvas.getContext('2d')!;
  g.scale(room.dpr, room.dpr);
  paint?.(g);
  return { canvas, g };
}

export const box = (g: G, x: number, y: number, w: number, h: number, r: number | number[], fill: string | CanvasGradient) => {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
};
