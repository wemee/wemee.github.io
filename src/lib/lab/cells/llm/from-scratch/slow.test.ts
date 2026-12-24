/** 要下載檔案的那幾格：網路很慢、沒有人碰，檔案一到也要自己把圖算出來，提示字元的星號也要收掉 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cellRoot, fakeDom } from '@/lib/lab/live/fakeDom';
import { mountCell } from '@/lib/lab/live/mount';
import { renderCode } from '@/lib/lab/live/render';
import type { CellDef } from '@/lib/lab/live/cell';

fakeDom();

const cells = import.meta.glob<{ default: CellDef<any> }>(['./05-*.ts', './06-*.ts', './07-*.ts', './08-*.ts']);
const DONE: Record<string, RegExp> = {
  '05': /^訓練 3000 步寫出來的：春.{60,}/,
  '06': /^沒有 cache，寫 20 個字讀了 210 次/,
  '07': /^再訓練 0 步，問 3 加 4，它答/,
  '08': /^訓練 0 步。評過的 8 題有 8 題照你說的答，沒評過的 92 題答對 92 題/,
};

describe.each(Object.keys(cells))('%s', (file) => {
  const want = DONE[file.slice(2, 4)];
  const frames: FrameRequestCallback[] = [];
  let clock = 0;
  let arrive!: (ok: boolean) => void;

  beforeEach(() => {
    vi.resetModules(); // 模型會記在模組裡，每次都要重新下載
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    frames.length = 0;
    const gate = new Promise<boolean>((done) => (arrive = done));
    vi.stubGlobal('fetch', async (path: string) => {
      if (!(await gate)) return { ok: false, status: 404 };
      const b = readFileSync(`public${path}`);
      return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
    });
  });
  afterEach(() => void vi.useRealTimers());

  const later = async (count: number) => {
    for (let i = 0; i < count; i++) {
      clock += 1000 / 60;
      frames.splice(0).forEach((f) => f(clock));
      vi.advanceTimersByTime(1000 / 60);
      for (let k = 0; k < 20; k++) await null;
    }
  };
  const open = async () => {
    const def = (await cells[file]()).default;
    const root = cellRoot(renderCode(def.code, def.params));
    const cell = mountCell(root, def);
    return { cell, root, label: () => root.querySelector('canvas')!.getAttribute('aria-label') };
  };

  it('等了兩秒才下載好，沒有人碰也會自己算完', async () => {
    const { cell, root, label } = await open();
    await later(120);
    expect(root.hasAttribute('data-busy')).toBe(true);
    expect(label()).not.toMatch(want);
    arrive(true);
    await later(60);
    expect(label()).toMatch(want);
    expect(root.hasAttribute('data-busy')).toBe(false);
    cell.destroy();
  });

  it('沒有下載成功，星號也要收掉', async () => {
    const { cell, root } = await open();
    await later(30);
    arrive(false);
    await later(30);
    expect(root.hasAttribute('data-busy')).toBe(false);
    cell.destroy();
  });
});
