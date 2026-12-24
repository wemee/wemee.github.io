/** 示範和使用者交接：八堂都掛起來演到一半，像人一樣去點、去拖。 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import tensorCell from '../cells/ml/pytorch/01-tensors-autograd';
import foldCell from '../cells/ml/pytorch/02-first-network';
import loopCell from '../cells/ml/pytorch/03-training-loop';
import cnnCell from '../cells/ml/pytorch/04-cnn';
import regCell from '../cells/ml/pytorch/05-regularization';
import gpuCell from '../cells/ml/pytorch/06-gpu';
import transferCell, { readWall, seats, sortWall } from '../cells/ml/pytorch/07-transfer-learning';
import capstoneCell from '../cells/ml/pytorch/08-capstone';
import type { CellDef } from '../live/cell';
import { cellRoot, fakeDom, layOut } from '../live/fakeDom';
import { mountCell } from '../live/mount';
import { renderCode } from '../live/render';
import { countRun } from './handoff';

const load = (name: string): ArrayBuffer => {
  const f = readFileSync(`public/lab/data/${name}`);
  return f.buffer.slice(f.byteOffset, f.byteOffset + f.length) as ArrayBuffer;
};

describe('示範演到一半就有人動手', () => {
  const lessons = { '01': tensorCell, '02': foldCell, '03': loopCell, '04': cnnCell, '05': regCell, '06': gpuCell, '07': transferCell, '08': capstoneCell } as Record<string, CellDef<any>>;
  const mount = (def: CellDef<any>, asleep = true) => {
    fakeDom();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(asleep); // 動畫迴圈睡著，只看值和那句話，不必真的訓練
    vi.stubGlobal('fetch', async (url: string) => {
      const body = load(url.split('/').at(-1)!);
      return { ok: true, arrayBuffer: async () => body, blob: async () => new Blob([]) };
    });
    vi.stubGlobal('createImageBitmap', async () => ({}));
    const root = cellRoot(renderCode(def.code, def.params), def.invite);
    root.className = 'cell';
    let handle: any;
    const onRun = vi.fn(() => 7);
    const live = mountCell(root, { ...def, run: (out: any) => def.run((handle = out)) }, { onRun });
    const send = (el: Element, type: string, x = -999, y = 0) =>
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y }));
    const slot = (name: string) => root.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;
    return {
      live,
      onRun,
      out: () => handle,
      wait: (ms: number) => vi.advanceTimersByTimeAsync(ms),
      label: () => root.querySelector('canvas')!.getAttribute('aria-label')!,
      reset: () => root.querySelector<HTMLButtonElement>('[data-reset]')!.click(),
      say: () => root.querySelector('[data-say]')!.textContent!,
      touch: () => send(root, 'pointerdown'),
      click: (name: string) => (send(slot(name), 'pointerdown'), slot(name).click()),
      /** 抓住那個數字，左右拖 dx */
      pull: (name: string, dx: number) => {
        layOut(slot(name), [400, 100, 40, 20]);
        send(slot(name), 'pointerdown', 420, 110);
        for (const k of [0.3, 0.7, 1]) send(slot(name), 'pointermove', 420 + dx * k, 110);
        send(slot(name), 'pointerup', 420 + dx, 110);
      },
      /** 在圖上從 a 拖到 b */
      stroke: (a: [number, number], b: [number, number]) => {
        const canvas = root.querySelector('canvas')!;
        layOut(canvas, [0, 0, canvas.offsetWidth, canvas.offsetHeight]); // 沒有縮放，座標就是畫布上的 px
        send(canvas, 'pointerdown', ...a);
        for (let k = 1; k <= 5; k++) send(canvas, 'pointermove', a[0] + ((b[0] - a[0]) * k) / 5, a[1] + ((b[1] - a[1]) * k) / 5);
        send(canvas, 'pointerup', ...b);
      },
      canvas: () => root.querySelector('canvas')!,
      /** 在圖上點一下 */
      tap: (x: number, y: number) => {
        const canvas = root.querySelector('canvas')!;
        layOut(canvas, [0, 0, canvas.clientWidth, canvas.clientHeight]);
        send(canvas, 'pointerdown', x, y);
        send(canvas, 'pointerup', x, y);
        canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));
      },
      end: () => (live.destroy(), vi.useRealTimers(), vi.unstubAllGlobals(), vi.restoreAllMocks()),
    };
  };
  /** 示範的每一步：動到一半，和停在那裡的時候，各是第幾毫秒 */
  const moments = ({ demo = [] }: CellDef<any>) => {
    let t = 0;
    return demo.flatMap(({ ms = 1100, hold = 250 }) => {
      const at = [t + 520 + ms / 2, t + 520 + ms + hold / 2];
      t += 520 + ms + hold;
      return at;
    });
  };

  // 08 的示範演在圖上，程式碼上的值本來就不動
  it.each(Object.keys(lessons).filter((name) => moments(lessons[name]).length))('%s：什麼時候去碰，都先回到原來的樣子，而且不算執行過', async (name) => {
    let moved = 0;
    for (const t of moments(lessons[name])) {
      const { live, onRun, wait, say, touch, end } = mount(lessons[name]);
      const home = { ...live.values };
      const invite = say();
      void live.demo();
      await wait(t);
      const before = { ...live.values };
      if (JSON.stringify(before) !== JSON.stringify(home)) moved++;
      touch();
      expect(live.values, `第 ${t} 毫秒`).toEqual(home);
      await wait(6000);
      expect(live.values, `第 ${t} 毫秒`).toEqual(home);
      expect(onRun).not.toHaveBeenCalled();
      if (JSON.stringify(before) !== JSON.stringify(home)) expect(say()).toBe(invite);
      end();
    }
    expect(moved).toBeGreaterThan(0);
  });

  /** 停在終點的時候最容易出事：要去的地方示範已經到了 */
  const held = (def: CellDef<any>) => moments(def).filter((_, i) => i % 2);
  it.each([
    ['02', 'r1', { r1: false, r2: true }],
    ['03', 'zero', { zero: false }],
    ['04', 'shuffle', { shuffle: true }],
  ])('%s：照著邀請句點，就是邀請句說的樣子', async (name, slot, want) => {
    for (const t of held(lessons[name])) {
      const { live, onRun, wait, click, end } = mount(lessons[name]);
      void live.demo();
      await wait(t);
      click(slot);
      await wait(1000);
      expect(live.values, `第 ${t} 毫秒`).toMatchObject(want);
      expect(onRun).toHaveBeenCalledTimes(1);
      end();
    }
  });
  it.each([
    ['01', 'x', -300, { x: -3, back: 0 }],
    ['05', 'p', 300, { p: 0.8 }],
    ['06', 'size', -300, { size: 64 }],
  ])('%s：照著邀請句把數字拖到底，有結論，算執行一次', async (name, slot, dx, want) => {
    for (const t of held(lessons[name])) {
      const { live, onRun, wait, say, pull, end } = mount(lessons[name]);
      const invite = say();
      void live.demo();
      await wait(t);
      pull(slot, dx);
      await wait(1000);
      expect(live.values, `第 ${t} 毫秒`).toMatchObject(want);
      expect(say(), `第 ${t} 毫秒`).not.toBe(invite);
      expect(onRun).toHaveBeenCalledTimes(1);
      end();
    }
  });

  it('07：示範停在亂數那面牆時點照片，換上去的就是點的那張', async () => {
    const wall = readWall(load('pytorch-horse-ship.bin'));
    const { horse, ship } = Object.fromEntries(Object.entries(transferCell.params).map(([k, p]: any) => [k, p.value]));
    const { lean, taught } = sortWall(wall, false, horse, ship);
    for (const i of [0, 17, 40, 63, 90].filter((n) => !taught.includes(n))) {
      const { live, onRun, wait, canvas: picture, tap, end } = mount(transferCell, false);
      await wait(50);
      void live.demo();
      await wait(held(transferCell)[0]);
      expect(live.values.weights).toBe('None');
      const canvas = picture();
      const { x, y, s } = seats(canvas.clientWidth, canvas.clientHeight, lean, taught).spots[i];
      tap(x + s / 2, y + s / 2);
      await wait(1500);
      const want = wall.label[i] ? { horse, ship: wall.ships.indexOf(i) } : { horse: wall.horses.indexOf(i), ship };
      expect(live.values, `第 ${i} 張`).toMatchObject({ weights: 'ResNet18_Weights.DEFAULT', ...want });
      expect(onRun).toHaveBeenCalledTimes(1);
      end();
    }
  });
  it('08：先拿掉 load_state_dict 再剪，點回來時跟沒剪過、有載權重的答案比', async () => {
    const { wait, say, click, stroke, end } = mount(capstoneCell);
    await wait(50);
    click('load');
    await wait(50);
    expect(say()).toContain('每一類都猜一成');
    const side = 300;
    for (const u of [0.12, 0.88]) stroke([u * side, 0.35 * side], [u * side, 0.98 * side]);
    await wait(50);
    expect(say()).toContain('點回來');
    click('load');
    await wait(50);
    expect(say()).toContain('從套頭衫變成 T 恤。這件你騙出 1 種別的答案');
    end();
  });
  it('08：剪過以後按復原，衣服也要變回沒剪過的', async () => {
    const { wait, say, label, click, stroke, reset, end } = mount(capstoneCell);
    const invite = say();
    await wait(50);
    const whole = label();
    expect(whole).toContain('套頭衫');
    for (const u of [0.12, 0.88]) stroke([u * 300, 105], [u * 300, 294]);
    click('load');
    await wait(50);
    expect(label()).not.toBe(whole);
    reset();
    await wait(50);
    expect(label()).toBe(whole);
    expect(say()).toBe(invite);
    end();
  });
  it('剪一刀、寫一個字算執行一次，程式碼上的值不變', async () => {
    const { live, onRun, out, wait, end } = mount(capstoneCell);
    const home = { ...live.values };
    countRun(out(), 'load');
    await wait(400);
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(live.values).toEqual(home);
    end();
  });
});
