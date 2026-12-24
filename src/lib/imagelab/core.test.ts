// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { Core } from './core';
import { fakeBrowser, fakePhoto } from './fake';
import { noEdit } from './geometry';

// 真的減色、各種格式、一整批的在 core.sim.test.ts，要跑十幾秒
vi.mock('./png8', async (real) => ({ ...(await real<typeof import('./png8')>()), encodePng8: (await import('./fake')).fakePng8 }));

it('格式選「自動」時，第一次壓就守住上限', async () => {
  // 被退件過：挑格式那一步先壓過一次，後面就把試壓小樣的大小當成整張的，要 60 KB 給了 98 KB
  fakeBrowser();
  const core = new Core();
  const base = { edit: noEdit(), edge: null, format: 'auto' } as const;
  await core.open('a', fakePhoto('png'), 'a.png');
  const made = await core.make('a', { ...base, aim: { by: 'bytes', max: 200e3, shrink: true } });
  expect(made.blob.size).toBeLessThanOrEqual(200e3);
  expect(made.over).toBe(false);
  // 報給畫面的極限也要是整張的大小
  const clear = await core.make('a', { ...base, aim: { by: 'look' } });
  expect(clear.limit.bytes).toBe(clear.blob.size);
});
