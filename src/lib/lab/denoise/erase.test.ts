/** 第 07 堂的「擦掉」：算完、迴圈睡著之後才按，右邊和下面那排也要跟著清掉。 */
import { expect, it, vi } from 'vitest';
import cell, { layout } from '../cells/diffusion/from-scratch/07-control';
import { cellRoot, fakeDom } from '../live/fakeDom';
import { mountCell } from '../live/mount';
import { renderCode } from '../live/render';

fakeDom();
// 這裡測的是什麼時候重算、什麼時候清掉，不是畫得好不好：換一個馬上算完的假模型
vi.mock('./unet', async (real) => ({ ...(await real<object>()), loadUNet: async () => ({ params: 0, predict: (x: Float32Array) => x.map((v) => v * 0.7) }) }));

/** 每張小圖是不是一片空白，記在畫布上；大畫布記下最後一次在每個位置畫了什麼 */
const drawn = new Map<string, boolean>();
const blank = new WeakMap<object, boolean>();
const fake = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
  const ctx = fake.call(this, '2d') as any;
  ctx.putImageData = ({ data }: ImageData) => blank.set(this, data.every((v, i) => v === data[i % 4]));
  ctx.drawImage = (img: object, x: number, y: number) => drawn.set(`${Math.round(x)},${Math.round(y)}`, blank.get(img)!);
  return ctx;
} as never;

it('擦掉之後右邊是空的，那句話回到邀請；再畫一筆又會動', async () => {
  const root = cellRoot(renderCode(cell.code, cell.params), cell.invite);
  const live = mountCell(root, { ...cell, demo: [] });
  const canvas = root.querySelector('canvas')!;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 48 }) as DOMRect; // 跟 fakeDom 的 offsetWidth 一樣，座標就是 1:1
  const { size, out, strip } = layout(800, 400);
  const seen = (x: number, y = 0) => drawn.get(`${Math.round(x)},${Math.round(y)}`) === false;
  const row = () => Array.from({ length: 10 }, (_, i) => seen(i * strip.step, strip.y)).filter(Boolean).length;
  const say = () => root.querySelector('[data-say]')!.textContent;
  const fire = (type: string, x: number, y: number) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0 }));
  const stroke = () => {
    fire('pointerdown', size - 2, 2); // 右上角：以前「擦掉」蓋在這裡，會吃掉起筆
    fire('pointermove', size * 0.3, size * 0.8);
    fire('pointerup', size * 0.3, size * 0.8);
  };
  const settled = () => vi.waitFor(() => expect(row()).toBe(10), { timeout: 15_000, interval: 20 });

  await settled();
  drawn.clear();
  stroke();
  await settled();
  expect([seen(0), seen(out)]).toEqual([true, true]);
  expect(say()).toContain('右邊是它改的');

  await new Promise((done) => setTimeout(done, 80)); // 迴圈睡著了
  drawn.clear();
  [...root.querySelectorAll('button')].find((b) => b.textContent === '擦掉')!.click();
  expect([seen(0), seen(out), row()]).toEqual([false, false, 0]);
  expect(drawn.has('0,0')).toBe(true); // 真的重畫過，不是什麼都沒發生
  expect(say()).toBe(cell.invite.replace(/`/g, ''));

  stroke();
  await settled();
  expect(seen(out)).toBe(true);
  live.destroy();
});

it('示範到一半就下筆，數字換回標題問的 6；自己選過的就不動它', async () => {
  const root = cellRoot(renderCode(cell.code, cell.params), cell.invite);
  const live = mountCell(root, cell);
  const canvas = root.querySelector('canvas')!;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 48 }) as DOMRect;
  const press = () => canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 20, clientY: 20, pointerId: 1, button: 0 }));
  void live.demo();
  await vi.waitFor(() => expect(live.values.digit).toBe('3'), { timeout: 5000, interval: 10 });
  press();
  expect(live.values.digit).toBe('6');
  live.set('digit', '8');
  await new Promise((done) => setTimeout(done, 60));
  press();
  expect(live.values.digit).toBe('8');
  live.destroy();
});
