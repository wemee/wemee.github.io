/**
 * 劇本。籤在進洞那一刻就抽好了，這裡只決定「怎麼演給你看」。
 * 同一齣戲會拿來演中的和沒中的，兩者的比例決定這齣戲有多可信（confidence），所以可以算、也可以寫出來。
 */
import { limitOf, RANGE, type Draw } from './core';

export type Cast = 'cai' | 'nezha';
/** 貓演員的樣子，畫面照這個畫 */
export type Pose = 'idle' | 'watch' | 'alert' | 'shout' | 'push' | 'strain' | 'fall' | 'win' | 'fake';
export type PlayId = 'plain' | 'near' | 'push' | 'revive' | 'sure' | 'rush' | 'tease' | 'rushHit' | 'gate' | 'gateMiss';

export interface Beat {
  /** 第幾秒 */
  t: number;
  pose?: Pose;
  /** 台詞（貓說的） */
  say?: string;
  /** 舞台指示，只有劇本上看得到 */
  cue?: string;
  /** 這一刻停下哪一輪 */
  stop?: 0 | 1 | 2;
  /** 給聲音與燈光 */
  hit?: 'reach' | 'drum' | 'stick' | 'slip' | 'win' | 'lose' | 'dark';
}

export interface Play {
  id: PlayId;
  title: string;
  /** 三個數字最後停在哪 */
  digits: [number, number, number];
  /** 聽牌的數字；沒聽牌是 null */
  reach: number | null;
  /** 中間那輪滑過頭之前先黏在這個數字上（假的） */
  stick: number | null;
  seconds: number;
  beats: Beat[];
}

type Weights = Partial<Record<PlayId, number>>;
/** 抽到什麼籤，會挑哪齣戲來演 */
export const CASTING: Record<'NORMAL' | 'ST', { hit: Weights; miss: Weights }> = {
  NORMAL: {
    hit: { near: 12, push: 55, revive: 25, sure: 8 },
    miss: { plain: 76, near: 17, push: 7 },
  },
  ST: {
    hit: { rushHit: 100 },
    miss: { rush: 94, tease: 6 },
  },
};

export const TITLES: Record<PlayId, string> = {
  plain: '隨便轉轉', near: '差一格', push: '用力推', revive: '假裝沒中', sure: '這次是真的',
  rush: '快快快', tease: '差一格（短版）', rushHit: '再來一次', gate: 'V 開門', gateMiss: '門沒開',
};

const share = (weights: Weights, id: PlayId) =>
  (weights[id] ?? 0) / Object.values(weights).reduce((sum, w) => sum + w, 0);

/** 坐在前面看起來一模一樣的戲：假裝沒中的那齣，前十二秒就是用力推 */
const SAME_LOOK: PlayId[][] = [['push', 'revive'], ['rush'], ['tease', 'rushHit']];

/** 看到這齣戲開演時，真的會中的機率（貝氏定理） */
export function confidence(id: PlayId, probability: number, phase: 'NORMAL' | 'ST' = 'NORMAL'): number {
  const p = limitOf(probability) / RANGE;
  const looks = SAME_LOOK.find((group) => group.includes(id)) ?? [id];
  const sum = (weights: Weights) => looks.reduce((total, one) => total + share(weights, one), 0);
  const real = p * sum(CASTING[phase].hit);
  const fake = (1 - p) * sum(CASTING[phase].miss);
  return real + fake === 0 ? 0 : real / (real + fake);
}

function pick(weights: Weights, r: number): PlayId {
  const entries = Object.entries(weights) as [PlayId, number][];
  let left = r * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [id, w] of entries) {
    left -= w;
    if (left < 0) return id;
  }
  return entries[0][0];
}

const LINES: Record<Cast, Record<'reach' | 'feel' | 'sleeve' | 'go' | 'please' | 'lose' | 'win' | 'wait' | 'sure' | 'gate', string>> = {
  cai: {
    reach: '聽牌！', feel: '這次有感覺！', sleeve: '讓開，我來！', go: '給我停在%！', please: '拜託拜託拜託',
    lose: '差一點點！', win: '中了！！', wait: '等一下！', sure: '這次是真的！', gate: '',
  },
  nezha: {
    reach: '聽牌！', feel: '感覺來了！', sleeve: '音樂大聲！', go: '停在%！停！', please: '再一下再一下',
    lose: '就差一格！', win: '中了！！', wait: '安可！', sure: '這次是真的！', gate: '門開了！',
  },
};

/** 給一張籤，排出整齣戲。gate：混合機的連莊區，抽的是「V 的門開不開」 */
export function writePlay(draw: Draw, cast: Cast, rng: () => number, gate = false): Play {
  const digit = () => Math.floor(rng() * 10);
  const line = LINES[cast];

  if (draw.phase === 'ST' && gate) {
    const beats: Beat[] = [
      { t: 0, pose: 'watch', cue: '門關著，燈一顆一顆亮' },
      { t: 0.5, pose: 'alert', hit: 'drum', cue: '亮到第二顆' },
      { t: 1, pose: 'alert', hit: 'drum', cue: '亮到第三顆' },
      draw.hit
        ? { t: 1.5, pose: 'shout', say: line.gate, hit: 'win', cue: '門打開' }
        : { t: 1.5, pose: 'idle', hit: 'lose', cue: '門沒開' },
    ];
    return {
      id: draw.hit ? 'gate' : 'gateMiss', title: draw.hit ? TITLES.gate : TITLES.gateMiss,
      digits: [0, 0, 0], reach: null, stick: null, seconds: draw.hit ? 2 : 1.7, beats,
    };
  }

  const id = pick(CASTING[draw.phase][draw.hit ? 'hit' : 'miss'], rng());
  const lucky = digit();
  /** 沒中的時候停在哪一格也是挑過的：剛好差一格 */
  const beside = (lucky + 1) % 10;
  const final = draw.hit ? lucky : beside;
  const go = line.go.replace('%', ` ${lucky} `);
  const make = (seconds: number, stick: number | null, beats: Beat[]): Play => ({
    id, title: TITLES[id], digits: [lucky, final, lucky], reach: lucky, stick, seconds, beats,
  });

  switch (id) {
    case 'plain':
    case 'rush': {
      const a = digit();
      let b = digit();
      if (b === a) b = (b + 1 + Math.floor(rng() * 9)) % 10;
      const c = digit();
      const k = id === 'rush' ? 0.12 : 0.85;
      return {
        id, title: TITLES[id], digits: [a, c, b], reach: null, stick: null, seconds: 2.3 * k,
        beats: [
          { t: 0, pose: 'idle', cue: '數字開始轉' },
          { t: 0.9 * k, stop: 0, cue: `左邊停 ${a}` },
          { t: 1.4 * k, stop: 2, cue: `右邊停 ${b}，沒聽牌` },
          { t: 1.9 * k, stop: 1, cue: `中間停 ${c}` },
        ],
      };
    }
    case 'near':
      return make(6, null, [
        { t: 0, pose: 'idle', cue: '數字開始轉' },
        { t: 0.9, stop: 0, cue: `左邊停 ${lucky}` },
        { t: 1.7, stop: 2, pose: 'alert', say: line.reach, hit: 'reach', cue: `右邊也停 ${lucky}` },
        { t: 3.4, pose: 'watch', hit: 'drum', cue: '中間越轉越慢' },
        draw.hit
          ? { t: 4.9, stop: 1, pose: 'win', say: line.win, hit: 'win', cue: `停在 ${lucky}` }
          : { t: 4.9, stop: 1, pose: 'fall', say: line.lose, hit: 'lose', cue: `停在 ${beside}` },
      ]);
    case 'tease':
      return make(1.7, null, [
        { t: 0, pose: 'alert', stop: 0, cue: `左邊停 ${lucky}` },
        { t: 0.2, stop: 2, hit: 'reach', cue: `右邊也停 ${lucky}` },
        { t: 1.3, stop: 1, pose: 'idle', hit: 'lose', cue: `中間停 ${beside}` },
      ]);
    case 'rushHit':
      return make(3, null, [
        { t: 0, pose: 'alert', stop: 0, cue: `左邊停 ${lucky}` },
        { t: 0.2, stop: 2, say: line.reach, hit: 'reach', cue: `右邊也停 ${lucky}` },
        { t: 1.5, stop: 1, pose: 'win', say: line.win, hit: 'win', cue: `中間停 ${lucky}` },
      ]);
    case 'sure':
      return make(7.4, null, [
        { t: 0, pose: 'win', say: line.sure, hit: 'reach', cue: '燈全亮。這齣只有中的時候才演' },
        { t: 1.6, stop: 0, cue: `左邊停 ${lucky}` },
        { t: 2.6, stop: 2, hit: 'drum', cue: `右邊停 ${lucky}` },
        { t: 5.2, stop: 1, pose: 'win', say: line.win, hit: 'win', cue: `中間停 ${lucky}` },
      ]);
    case 'revive':
      return make(17, lucky, [
        ...opening(line, lucky, go),
        { t: 12.4, stop: 1, pose: 'fall', say: line.lose, hit: 'lose', cue: `滑掉，停在 ${beside}（假的）` },
        { t: 13.8, pose: 'fall', hit: 'dark', cue: '關燈，停一拍，讓他死心' },
        { t: 15, pose: 'win', say: line.wait, hit: 'win', cue: `燈全開，數字翻成 ${lucky}` },
      ]);
    default:
      return make(14, lucky, [
        ...opening(line, lucky, go),
        draw.hit
          ? { t: 12.6, stop: 1, pose: 'win', say: line.win, hit: 'win', cue: `停住了，就是 ${lucky}` }
          : { t: 12.6, stop: 1, pose: 'fall', say: line.lose, hit: 'lose', cue: `滑掉，停在 ${beside}` },
      ]);
  }
}

const opening = (line: (typeof LINES)[Cast], lucky: number, go: string): Beat[] => [
  { t: 0, pose: 'idle', cue: '數字開始轉' },
  { t: 0.9, stop: 0, cue: `左邊停 ${lucky}` },
  { t: 1.7, stop: 2, pose: 'alert', say: line.reach, hit: 'reach', cue: `右邊也停 ${lucky}` },
  { t: 3.4, pose: 'shout', say: line.feel, hit: 'drum', cue: '背景換成紅的' },
  { t: 5.4, pose: 'push', say: line.sleeve, hit: 'drum', cue: '捲袖子，衝到最前面' },
  { t: 7.4, pose: 'strain', say: go, hit: 'drum', cue: '兩手推著數字' },
  { t: 10.2, pose: 'strain', say: line.please, hit: 'stick', cue: `卡在 ${lucky} 上，抖三下` },
];

/** 在第 t 秒，走到第幾句 */
export function beatAt(play: Play, t: number): number {
  let i = 0;
  while (i + 1 < play.beats.length && play.beats[i + 1].t <= t) i++;
  return i;
}
