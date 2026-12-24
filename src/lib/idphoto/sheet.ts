/** 把排好的相紙畫出來。預覽與下載用同一支，看到的就是印出來的。 */
import type { View } from './fit';
import type { Sheet } from './layout';
import { cmText, type Spec } from './specs';

export interface Shot {
  image: CanvasImageSource;
  view: View;
}

type Ctx = CanvasRenderingContext2D;

/** 裁好的一張畫在 (0,0)–(w,h)。照片不夠大的地方留白 */
export function drawPhoto(g: Ctx, { image, view }: Shot, spec: Spec, w: number, h: number): void {
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  // 自訂或校正都是等比，寬高各自算只是為了吃掉四捨五入
  g.scale(w / spec.w, h / spec.h);
  g.translate(spec.w / 2, spec.h / 2);
  g.rotate(-view.turn);
  g.scale(1 / view.perMm, 1 / view.perMm);
  g.translate(-view.x, -view.y);
  g.drawImage(image, 0, 0);
  g.restore();
}

/**
 * 裁好、縮好的一張。大圖直接縮成小圖會起毛邊，所以先畫成目標的 2ⁿ 倍再一次一次對半縮。
 * 原圖不夠大就不多畫，免得假裝有細節。
 */
export function renderPhoto(shot: Shot, spec: Spec, w: number, h: number): HTMLCanvasElement {
  const native = (spec.w * shot.view.perMm) / w;
  let n = Math.min(3, Math.max(0, Math.floor(Math.log2(native) + 0.001)));
  let from = canvas(w * 2 ** n, h * 2 ** n);
  drawPhoto(smooth(from), shot, spec, from.width, from.height);
  for (; n > 0; n--) {
    const to = canvas(from.width / 2, from.height / 2);
    smooth(to).drawImage(from, 0, 0, to.width, to.height);
    from = to;
  }
  return from;
}
function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
function smooth(c: HTMLCanvasElement): Ctx {
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  return g;
}

/** k：一公釐幾個像素。photo 是 renderPhoto 的結果，null 就只畫格子 */
export function drawSheet(g: Ctx, sheet: Sheet, photo: CanvasImageSource | null, k: number, ink = '#1c1a2b'): void {
  const { paper, spec, cells, w, h, ruler, scale } = sheet;
  g.imageSmoothingQuality = 'high';
  g.save();
  g.scale(k, k);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, paper.w, paper.h);
  for (const cell of cells) {
    g.save();
    g.translate(cell.x, cell.y);
    if (cell.turned) {
      g.translate(h, 0);
      g.rotate(Math.PI / 2);
    }
    if (photo) g.drawImage(photo, 0, 0, w, h);
    // 白底照片沒有這條線就不知道剪哪裡。畫在外緣，剪掉才不算邊框
    g.strokeStyle = '#9b9aa3';
    g.lineWidth = 0.12;
    g.strokeRect(-0.06, -0.06, w + 0.12, h + 0.12);
    g.restore();
  }

  /* 尺：印出來縮小了多少，量這條就知道 */
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineWidth = 0.16;
  g.beginPath();
  for (let mm = 0; mm <= 100; mm++) {
    const x = ruler.x + (ruler.length * mm) / 100;
    g.moveTo(x, ruler.y);
    g.lineTo(x, ruler.y + (mm % 10 === 0 ? 2.4 : mm % 5 === 0 ? 1.7 : 1));
  }
  g.moveTo(ruler.x - 0.08, ruler.y);
  g.lineTo(ruler.x + ruler.length + 0.08, ruler.y);
  g.stroke();
  // 字太小瀏覽器會自己放大，所以用大字級畫再縮
  const text = (s: string, x: number, y: number, size: number, align: CanvasTextAlign, weight = 700) => {
    g.save();
    g.translate(x, y);
    g.scale(size / 40, size / 40);
    g.font = `${weight} 40px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillText(s, 0, 0);
    g.restore();
  };
  for (let n = 0; n <= 10; n++) text(String(n), ruler.x + (ruler.length * n) / 10, ruler.y + 4.5, 1.9, 'center');
  // 校正放大之後尺會變長，兩邊剩下的地方不夠就不寫
  const side = ruler.x - 2.5;
  if (side > 14.5) {
    text(`${spec.name} ${cmText(spec)}`, side, ruler.y + 2, 1.9, 'right');
    text('要量到 10 公分', ruler.x + ruler.length + 2.5, ruler.y + 2, 1.9, 'left');
    if (Math.abs(scale - 1) > 0.002) text(`${scale > 1 ? '放大' : '縮小'}到 ${(scale * 100).toFixed(1)}%`, ruler.x + ruler.length + 2.5, ruler.y + 4.6, 1.8, 'left', 500);
  }
  g.restore();
}
