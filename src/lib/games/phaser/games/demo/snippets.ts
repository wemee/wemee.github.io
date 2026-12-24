/** 把 feel.ts 裡每個開關真正在跑的那幾行剪出來，印在頁面上。只在 build 時用。 */
import source from './feel.ts?raw';
import core from './core.ts?raw';
import type { SwitchId } from './switches';

export function snippet(id: SwitchId): string {
  const lines = source.split(`// @${id}\n`)[1]?.split('// @end')[0].split('\n').slice(0, -1);
  if (!lines) throw new Error(`feel.ts 裡找不到 @${id}`);
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => l.search(/\S/)));
  return lines.map((l) => l.slice(indent)).join('\n');
}

export const coreLines = core.trim().split('\n').length;
