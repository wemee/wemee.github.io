/** 把打草稿的過程存成一張會動的圖。每一格都重畫一次，不是錄螢幕，所以慢的手機存出來也一樣順 */
import { PAPER, write } from '../paper/pen';
import { Plot } from '../paper/plot';
import { same, type Chain } from './circles';
import { drawShow, rowOf } from './draw';
import { createGif, paletteOf } from './gif';
import { refit } from './link';
import { Show, lapsOf } from './show';

export const SIDE = 480;
/** 每秒 20 格。GIF 的時間單位是 1/100 秒，50 毫秒剛好整除 */
const FRAME = 0.05;
/** 描完之後停一下再重播，別人才看得清楚 */
const HOLD = 1600;
const VIEW = { x: [-7.5, 7.5], y: [-7.5, 7.5] } as const;
const ROOM = { x: [-5.6, 5.6], y: [-5.1, 5.1] } as const;

/** 存檔用的那一份：放大到剛好、節奏快一點。full 是頁面上寫的圓數，放大之後不要重算，兩邊才會一樣 */
export function reel(chain: Chain, full = same(chain)): Show {
  const fit = refit(chain, ROOM);
  const laps = lapsOf(fit, false, full).map((l, i, all) => ({ k: l.k, seconds: i < all.length - 1 ? l.seconds * 0.6 : Math.min(l.seconds, 3.2) }));
  return new Show(fit, laps, 0);
}

export function drawReel(g: CanvasRenderingContext2D, show: Show, side = SIDE): void {
  const u = side / SIDE;
  const p = new Plot(g);
  p.fit(side, side, VIEW, { bottom: 34 * u });
  p.begin();
  g.fillStyle = PAPER;
  g.fillRect(0, 0, side, side);
  p.grid('square', undefined, 26 * u);
  const row = rowOf(show.chain.circles.slice(0, show.full), { x: 24 * u, width: side - 48 * u, y: side - 52 * u, r: 24 * u });
  drawShow(p, show, { count: { x: 16 * u, y: 10 * u, size: 64 * u }, row });
  write(g, 'wemee.github.io/math/fourier', side - 14 * u, side - 13 * u, { size: 15 * u, align: 'right', pen: 'pencil' });
}

/** 做到一半可以放棄（signal）；tell 收到 0～1 的進度 */
export async function film(chain: Chain, { full, tell, signal }: { full?: number; tell?(done: number): void; signal?: AbortSignal } = {}): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const shoot = (show: Show) => {
    drawReel(g, show);
    return g.getImageData(0, 0, SIDE, SIDE).data;
  };

  // 先跑一趟，挑幾格來決定要用哪些顏色
  const scout = reel(chain, full);
  const samples: Uint8ClampedArray[] = [];
  let frames = 0;
  while (scout.phase !== 'done') {
    scout.step(FRAME);
    if (frames++ % 40 === 12) samples.push(shoot(scout));
  }
  samples.push(shoot(scout));
  const gif = createGif(SIDE, SIDE, paletteOf(samples));

  const show = reel(chain, full);
  for (let i = 0; i < frames; i++) {
    show.step(FRAME);
    // 筆剛好走完一圈的那一格，手臂停在收筆的地方
    if (show.phase === 'done') show.t = 0;
    gif.add(shoot(show), i === frames - 1 ? HOLD : FRAME * 1000);
    if (i % 4) continue;
    tell?.(i / frames);
    // 讓出畫面，進度才會動、按鈕才按得到
    await new Promise((r) => setTimeout(r));
    if (signal?.aborted) throw new DOMException('不做了', 'AbortError');
  }
  return new Blob([gif.end()], { type: 'image/gif' });
}
