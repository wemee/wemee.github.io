/** 把整棟公寓畫一遍，和樓下那一頁同一種長相。純畫圖，不碰 DOM；圖和字由外面給 */
import { FLOOR, HEAD, ME, type Box, type Cell, type House, type Zoom } from './droste';

type Picture = CanvasImageSource & { width: number; height: number };
export interface Sign { title: string; hint: string; /** 標題的 font，__ 是字級 */ face: string }
export interface Art {
  /** 還沒載好就給 null，先塗門牌的底色 */
  picture(id: string): Picture | null;
  sign(id: string): Sign | undefined;
  heading: string;
  /** 內文與大字的 font-family */
  family: string;
}

const INK = '#1c1a2b';
const WALL = '#ffc61a';
const SHADE = '#eaa800';
const ARROW = [[4, 12, 19, 12], [13, 5.5, 19.5, 12], [19.5, 12, 13, 18.5]];

const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function cover(g: CanvasRenderingContext2D, image: Picture, { x, y, w, h }: Box) {
  const k = Math.max(w / image.width, h / image.height);
  const [sw, sh] = [w / k, h / k];
  g.drawImage(image, (image.width - sw) / 2, (image.height - sh) / 2, sw, sh, x, y, w, h);
}

/** 自己那一間：黃牆、地板，和裡面那棟的影子。那棟本身由下一層來畫 */
function ownRoom(g: CanvasRenderingContext2D, house: House) {
  const { view: v, inward: s } = house;
  g.save();
  g.beginPath();
  g.rect(v.x, v.y, v.w, v.h);
  g.clip();
  g.fillStyle = WALL;
  g.fillRect(v.x, v.y, v.w, v.h);
  const floor = v.y + v.h * FLOOR;
  const [w, h] = [house.w * s.k, house.h * s.k];
  g.fillStyle = SHADE;
  g.fillRect(s.x + 9, s.y + 9, w, floor - s.y);
  g.fillRect(v.x, floor, v.w, v.h);
  g.fillStyle = INK;
  g.fillRect(v.x, floor - 4, v.w, 4);
  g.globalAlpha = 0.28;
  g.beginPath();
  g.moveTo(s.x, s.y + h);
  g.lineTo(s.x + w, s.y + h);
  g.lineTo(s.x + w + 58, floor);
  g.lineTo(s.x + w, floor);
  g.fill();
  g.restore();
}

/** 一整條樓梯間。整條的還沒畫好之前，先拿海報一張接一張往下貼 */
function shaft(g: CanvasRenderingContext2D, image: Picture, box: Box) {
  const { x, y, w, h } = box;
  const high = (image.height * w) / image.width;
  if (high > h * 0.7) return cover(g, image, box);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  for (let top = y; top < y + h; top += high) g.drawImage(image, x, top, w, high);
  g.restore();
}

function arrow(g: CanvasRenderingContext2D, x: number, y: number) {
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.beginPath();
  for (const [ax, ay, bx, by] of ARROW) {
    g.moveTo(x + ax * 1.08, y + ay * 1.08);
    g.lineTo(x + bx * 1.08, y + by * 1.08);
  }
  g.stroke();
}

function plate(g: CanvasRenderingContext2D, { room, plate: p }: Cell, sign: Sign | undefined, family: string) {
  g.fillStyle = room.bg;
  g.fillRect(p.x, p.y, p.w, p.h);
  if (!sign) return;
  g.fillStyle = g.strokeStyle = room.ink;
  g.textBaseline = 'middle';
  const title = (size: number) => (g.font = sign.face.replace('__', `${size}px`));
  if (room.plate === 'side') {
    g.textAlign = 'center';
    // 直排：一個字一格，標點靠右上
    const column = (text: string, x: number, top: number, size: number) => [...text].forEach((c, i) => {
      const mark = '，。'.includes(c) ? size * 0.55 : 0;
      g.fillText(c, x + mark, top + (i + 0.5) * size - mark);
    });
    title(44);
    column(sign.title, p.x + p.w / 2, p.y + 22, 46.6);
    g.font = `15px ${family}`;
    column(sign.hint, p.x + p.w / 2, p.y + 36 + 46.6 * [...sign.title].length, 15);
    return arrow(g, p.x + p.w / 2 - 13, p.y + p.h - 44);
  }
  const small = room.side === 'right';
  const pad = small ? 14 : 18;
  g.textAlign = 'left';
  title(small ? 25 : 30);
  g.fillText(sign.title, p.x + pad, p.y + (small ? 26 : 31));
  g.font = `15px ${family}`;
  g.fillText(sign.hint, p.x + pad, p.y + (small ? 52 : 60));
  arrow(g, p.x + p.w - pad - 26, p.y + p.h / 2 - 13);
}

/** 畫一棟。seen 是看得到的範圍（整棟自己的座標），外面的不畫 */
export function drawHouse(g: CanvasRenderingContext2D, house: House, art: Art, seen: Box) {
  g.fillStyle = INK;
  g.fillRect(0, 0, house.w, house.h);
  if (seen.y < HEAD) {
    g.fillStyle = WALL;
    g.font = `46px ${art.family}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(art.heading, 24, HEAD / 2 + 3);
  }
  for (const cell of house.cells) {
    if (!hits(cell.box, seen)) continue;
    const { room, view } = cell;
    if (room.id === ME) ownRoom(g, house);
    else {
      const image = art.picture(room.id);
      g.fillStyle = room.bg;
      g.fillRect(view.x, view.y, view.w, view.h);
      if (image) (room.side === 'stairs' ? shaft : cover)(g, image, view);
    }
    plate(g, cell, art.sign(room.id), art.family);
  }
}

type Make = (w: number, h: number) => HTMLCanvasElement;
/** 整棟比這個寬就直接畫，窄的用烤好的貼 */
const WIDEST = 640;

/** 縮小好幾倍再貼會閃，所以先烤一張，再一半一半縮下去，貼的時候挑剛好夠大的那張 */
export class Bake {
  private sheets: HTMLCanvasElement[] = [];
  constructor(private house: House, private art: Art, make: Make) {
    for (let w = WIDEST; w >= 5; w /= 2) this.sheets.push(make(w, Math.max(1, Math.round((w * house.h) / house.w))));
    this.redraw();
  }

  /** 給 only 就只重貼那幾間的畫面（隔壁房間正在演的） */
  redraw(only?: string[]) {
    const { house, art } = this;
    const [top, ...rest] = this.sheets;
    const g = top.getContext('2d')!;
    g.setTransform(top.width / house.w, 0, 0, top.height / house.h, 0, 0);
    g.imageSmoothingQuality = 'high';
    if (!only) drawHouse(g, house, art, { x: 0, y: 0, w: house.w, h: house.h });
    else for (const { room, view } of house.cells) {
      const image = only.includes(room.id) && art.picture(room.id);
      if (image) cover(g, image, view);
    }
    rest.forEach((sheet, i) => {
      const small = sheet.getContext('2d')!;
      small.imageSmoothingQuality = 'high';
      small.drawImage(this.sheets[i], 0, 0, sheet.width, sheet.height);
    });
  }

  at(dots: number) {
    return this.sheets.filter((s) => s.width >= dots).at(-1) ?? this.sheets[0];
  }
}

/** 從外到內一棟一棟疊上去。ratio 是一個 CSS px 有幾個點 */
export function drawFall(g: CanvasRenderingContext2D, house: House, art: Art, baked: Bake, stack: Zoom[], width: number, height: number, ratio: number) {
  g.imageSmoothingQuality = 'high';
  for (const { k, x, y } of stack) {
    const dots = k * house.w * ratio;
    if (dots <= WIDEST) {
      g.drawImage(baked.at(dots), x, y, k * house.w, k * house.h);
      continue;
    }
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    drawHouse(g, house, art, { x: -x / k, y: -y / k, w: width / k, h: height / k });
    g.restore();
  }
}
