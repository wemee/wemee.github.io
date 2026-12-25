/** 一整個畫面：背景、踏板、人、天花板。只看傳進來的狀態，不記任何東西 */
import { GAP, STOREY, boardX, boardY, DEBUT, type Building } from '../building';
import { FIELD, GLASS } from '../StairwellCore';
import { HAND, INK, Pen, SIGN, mix, multiply, type Ctx } from './pen';
import { chairman, kid, lostSlipper, mrsChang, you, type Look } from './people';
import { HINTS, HINT_SIZE, LIFT_HINT, SIGN_SIZE, hintRect, noteRect, plateRect, type Rect } from './notes';
import { notice } from './props';
import { Backdrop, NIGHT, artOf, isNight, shaftWalls, sky, type View } from './scene';
import { awning, board, ceiling, chains, stompWarning } from './things';
import type { WallNote } from './types';

export interface Figure {
  x: number;
  y: number;
  look: Look;
  /** 0～1，受傷時會閃 */
  alpha: number;
}

/** 一起跑的對手。後面的人先畫 */
export type RivalId = 'chang' | 'chairman' | 'kid';
export interface Rival extends Figure {
  id: RivalId;
}
export const RIVALS: Record<RivalId, { name: string; color: string; draw: (p: Pen, look: Look) => void }> = {
  chang: { name: '張太太', color: '#7a3fb0', draw: mrsChang },
  chairman: { name: '主委', color: '#b5520c', draw: chairman },
  kid: { name: '小孩', color: '#14724c', draw: kid },
};

export interface Mark {
  row: number;
  text: string;
  /** 你自己的紀錄旁邊卡著一隻拖鞋 */
  slipper: boolean;
}

/** 冒出來的字。寫在牆上，踏板和人都在它前面，所以再大也擋不到路 */
export interface Pop {
  x: number;
  y: number;
  text: string;
  /** 大字下面再一行小的 */
  note?: string;
  /** 0 剛出現 → 1 消失 */
  age: number;
  /** y 是離畫面頂端多遠，不跟著樓梯捲走 */
  pinned?: boolean;
  /** 招牌字，寫在牆上，像蓋章；不給就是誰說的話，手寫在泡泡裡 */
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
  rivals: Rival[];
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

export function drawFrame(g: Ctx, view: View, backdrop: Backdrop, f: Frame): void {
  const p = new Pen(g);
  p.narrow = view.right - view.left < 560;
  const top = f.cam - f.slab;
  const bottom = f.cam + f.depth + 60;
  const first = Math.max(0, Math.floor(top / STOREY));
  const last = Math.floor((f.cam + f.depth) / STOREY);

  if (first === 0) sky(p, view, top - 20, STOREY, 0);
  const look = f.you ?? f.rivals.at(-1) ?? { x: 200, y: f.cam + 300 };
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

  const from = Math.max(1, Math.floor((top - boardY(0)) / GAP));
  const rows = Array.from({ length: Math.ceil((bottom - boardY(from)) / GAP) }, (_, i) => from + i);

  // 牆上的東西：鐵鍊在最後面，才不會劃過告示上的字
  for (const row of rows) for (const b of f.building.row(row)) if (b.kind === 'lift') chains(p, boardX(b, f.t), b.y, b.width);
  for (let n = first; n <= last; n++) {
    const { note } = artOf(n);
    if (note) p.at(0, n * STOREY, () => wallNote(p, note, isNight(n)));
  }
  for (const kind of Object.keys(HINTS) as (keyof typeof HINTS)[]) {
    const y = boardY(DEBUT[kind]);
    if (y < top - 80 || y > bottom + 60) continue;
    const { x, y: at, w } = hintRect(f.building, kind);
    notice(p, x + w / 2, at, HINTS[kind], { size: HINT_SIZE, ink: INK, paper: '#ffe680', angle: 0.03 });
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

  // 大字寫在牆上，人和踏板都在它前面
  for (const pop of f.pops) if (pop.loud) shouted(p, pop);

  for (const row of rows) {
    f.building.row(row).forEach((b, i) => {
      if (!f.hidden(row, i)) board(p, b, boardX(b, f.t), f.t, f.squash(row, i));
    });
    if (row === DEBUT.lift) plate(p, plateRect(f.building.row(row)[0], f.t));
  }
  if (f.awning) awning(p, f.awning.x, f.cam, f.awning.hit);

  for (const who of f.rivals) if (who.alpha > 0) ghost(p, who, RIVALS[who.id].draw);
  if (f.rivals.length > 1) for (const who of f.rivals) nameTag(p, who);
  if (f.you) {
    const { x, y, alpha, look: mine } = f.you;
    p.at(x, y, () => you(p, mine), { alpha, scale: SIZE });
  }
  f.front?.(p);
  for (const pop of f.pops) if (!pop.loud) spoken(p, pop, f.cam);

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

/** 誰說的話：有底色的泡泡，飄到告示前面也讀得到。pinned 的是整棟樓在講，沒有尾巴 */
function spoken(p: Pen, pop: Pop, cam: number) {
  const { g } = p;
  const grow = 1 - (1 - Math.min(pop.age * 8, 1)) ** 3;
  g.save();
  g.globalAlpha = Math.min(1, (1 - pop.age) * 5);
  g.font = HAND.replace('{}', String(pop.size));
  const w = g.measureText(pop.text).width + 20;
  const h = pop.size + 13;
  const x = Math.min(Math.max(pop.x, w / 2 + 6), 394 - w / 2);
  g.translate(x, pop.y + (pop.pinned ? cam : 0));
  g.scale(0.6 + grow * 0.4, 0.6 + grow * 0.4);
  p.box(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4, INK, 9);
  if (!pop.pinned) {
    const tip = Math.min(Math.max(pop.x - x, 16 - w / 2), w / 2 - 16);
    p.poly(INK, tip - 8, h / 2 - 1, tip + 8, h / 2 - 1, tip, h / 2 + 11);
    p.box(-w / 2, -h / 2, w, h, '#fffbe9', 7);
    p.poly('#fffbe9', tip - 5, h / 2 - 1, tip + 5, h / 2 - 1, tip, h / 2 + 7);
  } else {
    p.box(-w / 2, -h / 2, w, h, '#fffbe9', 7);
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = pop.color;
  g.fillText(pop.text, 0, 1);
  g.restore();
}

function shouted({ g }: Pen, pop: Pop) {
  g.save();
  g.globalAlpha = Math.min(1, (1 - pop.age) * 3);
  g.font = SIGN.replace('{}', String(pop.size));
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  // 蓋章一樣重重落下，歪一點。連描邊都不出樓梯間
  const press = 1 + Math.max(0, 1 - pop.age * 9) * 0.35;
  const w = (g.measureText(pop.text).width / 2 + pop.size * 0.17 + 4) * press;
  g.translate(Math.min(Math.max(pop.x, w), 400 - w), pop.y);
  g.rotate(-0.06);
  g.scale(press, press);
  g.lineWidth = pop.size * 0.34;
  g.strokeStyle = INK;
  g.strokeText(pop.text, 0, 0);
  g.lineWidth = pop.size * 0.17;
  g.strokeStyle = '#fffbe9';
  g.strokeText(pop.text, 0, 0);
  g.fillStyle = pop.color;
  g.fillText(pop.text, 0, 0);
  if (pop.note) {
    g.font = HAND.replace('{}', '16');
    g.lineWidth = 5;
    g.strokeText(pop.note, 0, pop.size * 0.72);
    g.fillStyle = INK;
    g.fillText(pop.note, 0, pop.size * 0.72);
  }
  g.restore();
}

/** 每一層的告示。底圖染成半夜的時候它不在裡面，要自己染 */
function wallNote(p: Pen, note: WallNote, night: boolean) {
  const { x, y, w, h } = noteRect(note, p.narrow);
  // 只染一半，半夜也要讀得到字
  const dim = (c: string) => (night ? mix(multiply(c, NIGHT), c, 0.35) : c);
  if (note.sign) {
    p.box(x + 4, y + 5, w, h, 'rgba(38,20,66,.25)', 4).box(x, y, w, h, dim('#23754b'), 4);
    p.g.strokeStyle = dim('#ffffff');
    p.g.lineWidth = 1.8;
    p.g.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
    p.text(note.lines[0], x + w / 2, y + h / 2 + 0.5, SIGN_SIZE, dim('#ffffff'));
  } else {
    const at = note.flip ? { y: y + h, angle: Math.PI } : { y, angle: 0 };
    p.at(x + w / 2, at.y, () => notice(p, 0, 0, note.lines, { ink: night ? '#6d120c' : '#b3271a', paper: dim('#fffbe9') }), { angle: at.angle });
  }
}

/** 頭上的名牌。人擠在一起的時候靠它分辨誰是誰 */
function nameTag(p: Pen, { x, y, id, alpha }: Rival) {
  const { name, color } = RIVALS[id];
  const w = name.length * 12 + 9;
  p.at(Math.min(Math.max(x, w / 2 + 3), 397 - w / 2), y - 69, () => p.box(-w / 2, -8.5, w, 17, color, 4).text(name, 0, 0.5, 12, '#ffffff'), { alpha: Math.min(1, alpha + 0.3) });
}

/** 吊在車位下面的牌子，跟著車位走 */
function plate(p: Pen, { x, y, w, h }: Rect) {
  for (const wx of [x + 12, x + w - 12]) p.line(INK, 1.8, wx, y - 4, wx, y + 3);
  p.box(x - 1.5, y - 1.5, w + 3, h + 3, INK, 3).box(x, y, w, h, '#ffe680', 2);
  p.text(LIFT_HINT, x + w / 2, y + h / 2 + 0.5, HINT_SIZE, INK, { font: HAND });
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

