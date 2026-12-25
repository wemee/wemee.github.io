/** 真的在驗的地方。先找小因數，找不到才一步一步走棋盤；只把要畫的那幾列傳回去 */
import { lucasLehmer } from '../../numbers/checks';
import { pack, quick, rowsOf, stepAt } from './lottery';

export interface Ask { id: number; p: number; /** 最多畫幾列 */ most: number }
export type Reply = { id: number } & ({ factor: number | null } | { row: Uint8Array } | { prime: boolean });

const post = (r: Reply) => (self as unknown as Worker).postMessage(r);

self.onmessage = ({ data: { id, p, most } }: MessageEvent<Ask>) => {
  const factor = quick(p);
  post({ id, factor });
  if (factor) return;
  const rows = rowsOf(p, most), walk = lucasLehmer(p);
  for (let step = 0, row = 0; ; step++) {
    const { done, value } = walk.next();
    if (done) return post({ id, prime: value as boolean });
    if (step === stepAt(row, rows, p)) { post({ id, row: pack(value as bigint, p) }); row++; }
  }
};
