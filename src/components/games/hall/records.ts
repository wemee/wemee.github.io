/**
 * 「你上次打到哪」：只讀各遊戲自己的存檔，不寫。沒玩過就回空字串，不要寫 0。
 * 格式的出處：docs/redesign/invariants.md 第 1 段。讀到看不懂的就當作沒有。
 */
import { storeyName, storeyOf } from '@/lib/games/stairs/building';

type Box = Pick<Storage, 'getItem'>;

const parse = (box: Box, key: string): any => {
  try {
    return JSON.parse(box.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};
/** createStore 存的是 { v, data } */
const data = (box: Box, key: string) => parse(box, key)?.data;
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const say = (n: number, text: (n: string) => string) => (n ? text(n.toLocaleString('en-US')) : '');
const clock = (t: number) => `${Math.floor(t / 60)} 分 ${String(Math.floor(t % 60)).padStart(2, '0')} 秒`;

const READ: Record<string, (box: Box) => string> = {
  breakout: (b) => say(count(data(b, 'breakout')?.weeks), (n) => `你熬過 ${n} 個禮拜`),
  stairs: (b) => { const row = count(parse(b, 'stairsDeepest')); return row ? `你最深到${storeyName(storeyOf(row))}` : ''; },
  tactics: (b) => { const s = data(b, 'wemee:tactics'); return say(count(s?.streak), (n) => `你連演了 ${n} 天`) || say(count(s?.best), (n) => `你連演到第 ${n} 幕`); },
  tetris: (b) => {
    const wins = data(b, 'wemee.tetris')?.wins;
    const won = wins ? Object.values(wins).reduce((s: number, v) => s + count(v), 0) : 0;
    return say(won, (n) => `你贏過機器 ${n} 次`) || say(count(parse(b, 'wemee.tetris.soloBest')) || count(parse(b, 'tetrisHighScore')), (n) => `你的最高分 ${n}`);
  },
  'tower-defense': (b) => say(count(parse(b, 'wemee:tower-defense:best')) || count(parse(b, 'wemee.tower-defense.bestWave')), (n) => `你撐到第 ${n} 波`),
  tasting: (b) => say(count(parse(b, 'tasting:best')), (n) => `你最多省過 ${n} 元`),
  snake: (b) => (data(b, 'wemee:snake')?.tiles?.length ? '你鋪滿過整片地板' : say(count(data(b, 'wemee:snake')?.best), (n) => `你最長養到 ${n} 節`)),
  artillery: (b) => say(count(parse(b, 'artilleryBestStage')), (n) => `你打到第 ${n} 關`),
  warfront: (b) => { const best = data(b, 'wemee.warfront')?.best; const t = best ? Math.min(...Object.values(best).map((v) => count(v) || Infinity)) : Infinity; return Number.isFinite(t) ? `你最快 ${clock(t)}破城` : ''; },
  sudoku: (b) => {
    const s = data(b, 'wemee:sudoku');
    return s?.current ? '你有一份寫到一半' : say(count(s?.results?.length), (n) => `你寫完 ${n} 份`);
  },
  // 另一個 repo 的存檔，手動和自動分開記
  'office-smash': (b) => { const s = parse(b, 'office-best-60-restock'); return say(Math.max(count(s?.manual), count(s?.auto)), (n) => `你最高砸了 ${n} 分`); },
};

export function recordOf(id: string, box: Box): string {
  try {
    return READ[id]?.(box) ?? '';
  } catch {
    return '';
  }
}
