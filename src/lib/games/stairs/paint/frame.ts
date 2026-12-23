/** 一整個畫面：背景、踏板、人、天花板。只看傳進來的狀態，不記任何東西 */
import { STOREY, boardX, boardY, DEBUT, type Building, type BoardKind } from '../building';
import { FIELD, GLASS } from '../StairwellCore';
import { HAND, INK, Pen, SIGN, type Ctx } from './pen';
import { lostSlipper, mrsChang, you, type Look } from './people';
import { notice } from './props';
import { Backdrop, artOf, isNight, shaftWalls, sky, type View } from './scene';
import { awning, board, ceiling, stompWarning } from './things';

export interface Figure {
  x: number;
  y: number;
  look: Look;
  /** 0～1，受傷時會閃 */
  alpha: number;
}

export interface Mark {
  row: number;
  text: string;
  /** 你自己的紀錄旁邊卡著一隻拖鞋 */
  slipper: boolean;
}

export interface Pop {
  x: number;
  y: number;
  text: string;
  /** 0 剛出現 → 1 消失 */
  age: number;
  /** y 是離畫面頂端多遠，不跟著樓梯捲走 */
  pinned?: boolean;
  /** 招牌字，粗的；不給就是手寫 */
  loud?: boolean;
  size: number;
  color: string;
}

export interface Frame {
  building: Building;
  cam: number;
  /** 看得到多高（直的螢幕會比規則的 FIELD 多露出一截） */
  depth: number;
  /** 第幾步，可以是小數 */
  t: number;
  /** 真實秒數，給背景動畫 */
  clock: number;
  you: Figure | null;
  chang: Figure | null;
  /** 踏板被踩的程度與已經不見的踏板 */
  squash(row: number, index: number): number;
  hidden(row: number, index: number): boolean;
  marks: Mark[];
  pops: Pop[];
  awning: { x: number; hit: number } | null;
  /** 天花板水泥的厚度（世界單位），網站的細條就疊在上面 */
  slab: number;
  /** 粒子之類的東西，畫在人前面 */
  front?(p: Pen): void;
}

const HINTS: Record<Exclude<BoardKind, 'step'>, string[]> = {
  box: ['紙箱會扁', '別站太久'],
  bed: ['床墊回收', '還很彈'],
  cactus: ['仙人掌', '會痛'],
  treadmill: ['跑步機', '免費自取'],
  lift: ['車位', '自己會動'],
};

export function drawFrame(g: Ctx, view: View, backdrop: Backdrop, f: Frame): void {
  const p = new Pen(g);
  p.narrow = view.right - view.left < 560;
  const top = f.cam - f.slab;
  const bottom = f.cam + f.depth + 60;
  const first = Math.max(0, Math.floor(top / STOREY));
  const last = Math.floor((f.cam + f.depth) / STOREY);

  if (first === 0) sky(p, view, top - 20, STOREY, 0);
  const look = f.you ?? f.chang ?? { x: 200, y: f.cam + 300 };
  for (let n = first; n <= last; n++) {
    backdrop.draw(g, n, view);
    g.save();
    g.beginPath();
    g.rect(view.left, n ? n * STOREY : top - 20, view.right - view.left, n ? STOREY : STOREY - top + 20);
    g.clip();
    g.translate(0, n * STOREY);
    if (isNight(n)) g.globalAlpha = 0.45;
    artOf(n).live?.(p, f.clock, (f.cam + FIELD - (n + 0.6) * STOREY) / (FIELD * 0.7), { x: look.x, y: look.y - 30 - n * STOREY });
    g.restore();
  }
  shaftWalls(p, Math.max(top, STOREY), bottom);

  // 牆上的東西
  for (const [kind, row] of Object.entries(DEBUT) as [Exclude<BoardKind, 'step'>, number][]) {
    const b = f.building.row(row)[0];
    if (b.y < top - 80 || b.y > bottom) continue;
    notice(p, Math.min(Math.max(b.x + b.width / 2, 52), 348), b.y - 66, HINTS[kind], { size: 14, ink: INK, paper: '#ffe680', angle: 0.03 });
  }
  for (const m of f.marks) {
    const y = boardY(m.row);
    if (y < top || y > bottom) continue;
    p.g.setLineDash([9, 7]);
    p.line('rgba(226,50,31,.85)', 2.4, 8, y + 30, 392, y + 30);
    p.g.setLineDash([]);
    p.g.font = HAND.replace('{}', '15');
    const w = p.g.measureText(m.text).width + 16;
    const x = m.slipper ? 390 - w : 10;
    p.box(x, y + 18, w, 23, '#e2321f', 3).text(m.text, x + w / 2, y + 30, 15, '#ffffff', { font: HAND });
    if (m.slipper) lostSlipper(p, x - 16, y + 27, -0.5, 1.05);
  }

  // 踏板
  const from = Math.max(1, Math.floor((top - boardY(0)) / 84));
  for (let row = from; boardY(row) < bottom; row++) {
    f.building.row(row).forEach((b, i) => {
      if (!f.hidden(row, i)) board(p, b, boardX(b, f.t), f.t, f.squash(row, i));
    });
  }
  if (f.awning) awning(p, f.awning.x, f.cam, f.awning.hit);

  for (const [who, draw] of [[f.chang, mrsChang], [f.you, you]] as const) {
    if (!who || who.alpha <= 0) continue;
    if (who === f.chang) ghost(p, who, draw);
    else p.at(who.x, who.y, () => draw(p, who.look), { alpha: who.alpha, scale: SIZE });
  }
  f.front?.(p);

  for (const pop of f.pops) {
    const rise = 1 - (1 - Math.min(pop.age * 2.4, 1)) ** 3;
    const { g } = p;
    g.save();
    g.globalAlpha = Math.min(1, (1 - pop.age) * 3);
    g.font = (pop.loud ? SIGN : HAND).replace('{}', String(pop.size));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const w = g.measureText(pop.text).width / 2;
    g.translate(Math.min(Math.max(pop.x, w + 12), 388 - w), pop.y - rise * 20 + (pop.pinned ? f.cam : 0));
    if (pop.loud) {
      // 蓋章一樣重重落下，歪一點
      const press = 1 + Math.max(0, 1 - pop.age * 9) * 0.7;
      g.rotate(-0.07);
      g.scale(press, press);
      g.lineWidth = pop.size * 0.34;
      g.strokeStyle = INK;
      g.strokeText(pop.text, 0, 0);
    }
    g.lineWidth = pop.size * (pop.loud ? 0.17 : 0.28);
    g.strokeStyle = '#fffbe9';
    g.strokeText(pop.text, 0, 0);
    g.fillStyle = pop.color;
    g.fillText(pop.text, 0, 0);
    g.restore();
  }

  // 天花板
  const sag = f.building.sag(f.t);
  const rumble = f.building.rumble(f.t);
  const n = nextStomp(f.building, f.t);
  stompWarning(p, f.cam, n, rumble, f.t);
  const shake = rumble ? Math.sin(f.t * 1.9) * rumble * 2 : 0;
  p.box(0, f.cam, 400, sag + GLASS + 22, p.fade(f.cam + sag, f.cam + sag + GLASS + 22, 'rgba(38,20,66,.42)', 'rgba(38,20,66,0)'));
  ceiling(p, f.cam + sag + shake, top - 20, f.t, rumble);
  // 這塊水泥就是網站的細條，和中間往下砸的那一截是同一塊
  p.box(view.left, top - 20, view.right - view.left, f.slab + 20.5, p.fade(top, f.cam, '#d8cdbd', '#b9aca3'));
  p.box(view.left, f.cam - 5, -view.left, 5, INK).box(400, f.cam - 5, view.right - 400, 5, INK);
  if (sag + shake < 5) ceiling(p, f.cam + sag + shake, f.cam - 5, f.t, rumble);

  // 底下：再掉就沒了
  const floor = f.cam + FIELD;
  p.box(0, floor - 70, 400, 70 + Math.max(0, f.depth - FIELD), p.fade(floor - 70, floor + 10, 'rgba(29,24,41,0)', 'rgba(29,24,41,.55)'));
}

/** 這一次（或下一次）會砸多深 */
function nextStomp(building: Building, t: number): number {
  let n = 0;
  while (building.stomp(n).at + 10 < t) n++;
  return building.stomp(n).depth;
}

/** 畫得比判定的身體大一點，看起來碰到玻璃時其實還有一點點空間 */
const SIZE = 1.2;

/** 半透明的人要先畫在別的紙上，不然手腳重疊的地方會透出來 */
let paper: HTMLCanvasElement | null = null;
function ghost(p: Pen, who: Figure, draw: (p: Pen, look: Look) => void) {
  const k = 3;
  paper ??= Object.assign(document.createElement('canvas'), { width: 100 * k, height: 100 * k });
  const g = paper.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, paper.width, paper.height);
  g.setTransform(k * SIZE, 0, 0, k * SIZE, 50 * k, 75 * k);
  draw(new Pen(g), who.look);
  p.g.save();
  p.g.globalAlpha *= who.alpha;
  p.g.drawImage(paper, who.x - 50, who.y - 75, 100, 100);
  p.g.restore();
}

