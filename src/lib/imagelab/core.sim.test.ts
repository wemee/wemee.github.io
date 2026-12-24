// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { Core, type Recipe } from './core';
import { fakeBrowser, fakePhoto } from './fake';
import type { Format } from './formats';
import { noEdit } from './geometry';

beforeAll(fakeBrowser);
type Kind = Parameters<typeof fakePhoto>[0];

const make = async (kind: Kind, recipe: Partial<Recipe>, core = new Core(), id = 'a') => {
  await core.open(id, fakePhoto(kind), `a.${kind}`);
  return core.make(id, { edit: noEdit(), edge: null, format: 'auto', aim: { by: 'look' }, ...recipe });
};

describe('「小於幾 KB」說到做到', () => {
  const kinds: Kind[] = ['png', 'tiff', 'bmp', 'jpeg'];
  const formats: (Format | 'auto')[] = ['auto', 'jpeg', 'webp', 'png'];
  it.each(kinds.flatMap((k) => formats.map((f) => [k, f] as const)))('%s 存成 %s：第一次壓就不超過', async (kind, format) => {
    for (const max of [200e3, 60e3]) {
      const made = await make(kind, { format, aim: { by: 'bytes', max, shrink: true } });
      expect(made.blob.size, `${max}`).toBeLessThanOrEqual(max);
      expect(made.over).toBe(false);
    }
  });

  it('一批裡的每一張都守，壓過的再壓一次結果一樣', async () => {
    const core = new Core(1e8, 2);
    const recipe = { aim: { by: 'bytes', max: 60e3, shrink: true } } as const;
    const sizes: number[] = [];
    for (const [i, kind] of kinds.entries()) sizes.push((await make(kind, recipe, core, `i${i}`)).blob.size);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(60e3);
    expect((await make(kinds[0], recipe, core, 'i0')).blob.size).toBe(sizes[0]);
  });

  it('小到離譜就一路縮到塞得進去；真的塞不進去要老實說', async () => {
    const tiny = await make('png', { aim: { by: 'bytes', max: 2e3, shrink: true } });
    expect(tiny.blob.size).toBeLessThanOrEqual(2e3);
    const never = await make('png', { aim: { by: 'bytes', max: 40, shrink: true } });
    expect(never.over).toBe(true);
  });
});
