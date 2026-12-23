/** 課程 id → 互動格。一堂一個檔案，瀏覽器只會載到自己那一個。 */
import type { CellDef } from './live/cell';

const files = import.meta.glob<{ default: CellDef<any> }>(['./cells/*/*/*.ts', '!./cells/**/*.test.ts']);

export const hasCell = (id: string): boolean => `./cells/${id}.ts` in files;

export async function loadCell(id: string): Promise<CellDef<any> | undefined> {
  const load = id === 'home' ? () => import('./home') : files[`./cells/${id}.ts`];
  return load && ((await load()).default as CellDef<any>);
}
