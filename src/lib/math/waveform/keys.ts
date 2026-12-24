/** 紙琴的琴鍵。note 是離中央 Do 幾個半音 */
export interface Key {
  note: number;
  black: boolean;
  /** 白鍵：第幾個白鍵；黑鍵：在第幾條縫上（1 是第一、二個白鍵中間） */
  at: number;
  /** 簡譜 */
  label: string;
  /** 簡譜上面那一點，高八度 */
  high: number;
  /** 電腦鍵盤。用實體位置，開著注音也彈得動 */
  code: string;
  letter: string;
}

export const MAX_KEYS = 16;
const WHITE = [0, 2, 4, 5, 7, 9, 11];
/** Z 那一排是低八度、Q 那一排是高八度，黑鍵在它們上面一排，和真的琴一樣 */
const CODES = 'KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU KeyI Digit9 KeyO'.split(' ');

export const hzOf = (note: number): number => 440 * 2 ** ((note - 9) / 12);

export function keyboard(whites: number): Key[] {
  const keys: Key[] = [];
  const add = (note: number, black: boolean, at: number, label: string) =>
    keys.push({ note, black, at, label, high: Math.floor(note / 12), code: CODES[note], letter: CODES[note]?.replace(/Key|Digit/, '') });
  for (let i = 0; i < whites; i++) add(WHITE[i % 7] + 12 * Math.floor(i / 7), false, i, String((i % 7) + 1));
  for (let i = 0; i < whites - 1; i++) if (i % 7 !== 2 && i % 7 !== 6) add(WHITE[i % 7] + 12 * Math.floor(i / 7) + 1, true, i + 1, '');
  return keys;
}

/** 小星星（舊法國童謠，早就是公版）。六句，note 是半音 */
export const SONG = [
  [0, 0, 7, 7, 9, 9, 7],
  [5, 5, 4, 4, 2, 2, 0],
  [7, 7, 5, 5, 4, 4, 2],
  [7, 7, 5, 5, 4, 4, 2],
  [0, 0, 7, 7, 9, 9, 7],
  [5, 5, 4, 4, 2, 2, 0],
];
/** 一拍幾秒；每句最後一個音兩拍 */
export const BEAT = 0.42;

/** 一句彈到第 t 秒，現在是哪個音。null 是兩個音中間的空隙，undefined 是彈完了 */
export function playing(phrase: readonly number[], t: number): number | null | undefined {
  const i = Math.min(Math.floor(t / BEAT), phrase.length - 1);
  const into = t - i * BEAT;
  if (into >= BEAT * (i === phrase.length - 1 ? 2 : 1)) return undefined;
  const hold = i === phrase.length - 1 ? BEAT * 1.8 : BEAT * 0.82;
  return into < hold ? phrase[i] : null;
}
