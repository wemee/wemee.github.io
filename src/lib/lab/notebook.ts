/** 建置時讀 notebooks/ 裡的 .ipynb。只在伺服器端用。 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

interface RawCell {
  cell_type: string;
  source: string[] | string;
}

/** 這本 notebook 的程式碼，一格一段；只裝套件的格子不算 */
export function codeCells(notebook: string): string[] {
  const file = path.join(process.cwd(), 'notebooks', notebook);
  const { cells } = JSON.parse(readFileSync(file, 'utf8')) as { cells: RawCell[] };
  return cells
    .filter((c) => c.cell_type === 'code')
    .map((c) => (Array.isArray(c.source) ? c.source.join('') : c.source).trim())
    .filter((s) => s && !s.split('\n').every((l) => !l.trim() || l.startsWith('%pip')));
}
