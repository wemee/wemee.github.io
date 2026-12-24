/** 彩排：把 story.ts 與 ending.ts 的每一種狀況都走一遍，收集所有說得出來的話。只給測試和量字的腳本用 */
import { crowdLine, pairLine, type Line } from './ending';
import { NAMES } from './ink';
import { HAND_MASS, MAX_BODIES } from './Night';
import { story, type Act, type Moment } from './story';
import { TARGETS } from './targets';

const YES_NO = [true, false];

/** 每個欄位各給幾個值，排出所有組合 */
function* mix<T extends object>(choices: { [K in keyof T]: readonly T[K][] }): Generator<T> {
  const keys = Object.keys(choices) as (keyof T)[];
  const total = keys.reduce((n, key) => n * choices[key].length, 1);
  for (let k = 0; k < total; k++) {
    let rest = k;
    const out = {} as T;
    for (const key of keys) {
      out[key] = choices[key][rest % choices[key].length];
      rest = Math.floor(rest / choices[key].length);
    }
    yield out;
  }
}

const SEATS = [-1, ...NAMES.keys()];

const pairEndings = (): Line[] =>
  [...mix({ a: SEATS, b: SEATS, sureA: YES_NO, sureB: YES_NO, touched: YES_NO, parted: YES_NO, fanned: YES_NO, lagging: YES_NO })].map(({ a, b, sureA, sureB, ...rest }) =>
    pairLine({ threw: [a, b], sure: [sureA, sureB], ...rest }),
  );

const crowdEndings = (): Line[] => [...mix({ most: [40, 98, 100], who: [...NAMES.keys()], parted: YES_NO })].map(({ most, who, parted }) => crowdLine(most, who, parted));

export function everyLine(): Line[] {
  const found = new Map<string, Line>();
  const hear = (moments: Iterable<Moment>) => {
    for (const m of moments) {
      const line = story(m);
      if (line) found.set(`${line.main}\n${line.sub}`, { main: line.main, sub: line.sub });
    }
  };
  const acts: Act[] = ['live', 'demo', 'replay'];
  const still = { target: [TARGETS[0]], loan: [undefined], turning: [undefined], ended: [undefined], open: [20], hand: [undefined], split: [undefined], dull: [undefined], gone: [true], spent: [false], parted: [true], seen: [false], held: [undefined], mass: [0], throwing: [false], thrown: [0], count: [3], slots: [MAX_BODIES], cast: [3], rushing: [false] };

  // 還沒裂開
  hear(mix<Moment>({ ...still, target: TARGETS, act: acts, crowd: YES_NO, touch: YES_NO, open: [1, 10, 20], hand: [undefined, 1, 30], mass: [0, HAND_MASS, HAND_MASS * 2.5], throwing: YES_NO, thrown: [0, 1], count: [3, MAX_BODIES], cast: [2, 3], rushing: YES_NO }));
  // 倒帶、借示範的手、甩過頭、裂開
  hear(mix<Moment>({ ...still, act: acts, crowd: YES_NO, touch: YES_NO, turning: [undefined, 'pair', 'crowd'], loan: [undefined, 'spent', 'calm', 'stuck'], open: [1, 10], hand: [undefined, 1], split: [undefined, 1, 5, 8], dull: [undefined, 0.5, 2], gone: YES_NO, parted: YES_NO, seen: YES_NO, count: Array.from({ length: MAX_BODIES - 1 }, (_, k) => k + 2), cast: [2, 3] }));
  // 收工：每一種結局，配上每一種後話
  for (const crowd of YES_NO) {
    const ended = (crowd ? crowdEndings() : pairEndings()).flatMap((last) => [1, 9, 20].map((age) => ({ age, last })));
    hear(mix<Moment>({ ...still, act: acts, crowd: [crowd], touch: YES_NO, ended, split: [8], spent: YES_NO, parted: YES_NO, held: [undefined, 8.9, 38.9] }));
  }
  return [...found.values()];
}
