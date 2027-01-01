/**
 * 《我看看就好》的聲音，全部即時合成，旋律是自己寫的。
 *
 * 一家百貨只有一首主題曲，五個音的動機照著「我看看就好」的聲調走（低、高、中、高、低）：
 *   day 輕巴薩諾瓦、sale 同一首變成週年慶、closing 只剩低音與零星電鋼琴、duty 走路低音加彈指。
 * 速度是從客人的腳程算出來的：直直走著吃，剛好一口一個八分音符（closing 是十六分）。
 *
 * 分三層：譜（arrange／auction，純資料，測試與列表都看它）→ 樂手（createDeck，吃任何
 * AudioContext，離線也能渲染）→ createSound（接 kit 的節拍器、靜音與解鎖）。
 */
import { envelope, hz, sound as kit } from '@/lib/kit/sound';
import { paceOf, RULES } from './rules';
import type { ClerkId, GameEvent, Scene, Spot } from './types';

export type Tune = Scene | 'duty';

export type CueName =
  | 'start' | 'rewind' | 'lights-out' | 'lights-on' | 'caption' | 'bill' | 'door'
  | 'ding' | 'print' | 'stamp' | 'card' | 'treat' | 'over' | 'win' | 'lose';

export interface Sound {
  /** 換配樂；null 停。再回到同一首時從下一句開頭接，不倒回第一小節 */
  scene(scene: Tune | null): void;
  event(e: GameEvent): void;
  /** 每秒幾次即可：緊張程度、殺價剩幾秒、看穿時悶住 */
  state(s: { left: number; haggle: number; xray: boolean }): void;
  cue(name: CueName): void;
  destroy(): void;
}

// ───────────────────────── 譜 ─────────────────────────

/** 一小節 16 格、一句四小節、整首 32 小節（A A' B A'） */
export const BAR = 16;
export const PHRASE = BAR * 4;
export const BARS = 32;

/** 音名 → MIDI 編號，移調與算音程都用它 */
export const midi = (name: string) => Math.round(69 + 12 * Math.log2(hz(name) / 440));
const freq = (note: number) => 440 * 2 ** ((note - 69) / 12);

export interface Chord {
  name: string;
  root: number;
  fifth: number;
  /** 電鋼琴按的四個音，不含根音（低音在彈） */
  comp: number[];
  /** 吃東西的音從這裡挑，都避開會打架的音 */
  scale: number[];
}

const chord = (name: string, root: string, fifth: string, comp: string, scale: string): Chord => ({
  name,
  root: midi(root),
  fifth: midi(fifth),
  comp: comp.split(' ').map(midi),
  scale: scale.split(' ').map((n) => midi(`${n}4`) % 12),
});

const CHORDS = Object.fromEntries(
  [
    chord('G^9', 'G2', 'D2', 'F#3 A3 B3 D4', 'G A B D E'),
    chord('G69', 'G2', 'D2', 'A3 B3 D4 E4', 'G A B D E'),
    chord('Em9', 'E2', 'B2', 'G3 B3 D4 F#4', 'G A B D E'),
    chord('Am9', 'A2', 'E2', 'C3 G3 B3 E4', 'G A B D E'),
    chord('D13', 'D2', 'A2', 'C3 F#3 B3 E4', 'F# A B D E'),
    chord('D7b9', 'D2', 'A2', 'C3 F#3 A3 Eb4', 'F# A C D Eb'),
    chord('C^9', 'C3', 'G2', 'E3 G3 B3 D4', 'G A B D E'),
    chord('Cm69', 'C3', 'G2', 'Eb3 G3 A3 D4', 'G A C D Eb'),
    chord('Bm7', 'B2', 'F#2', 'A3 B3 D4 F#4', 'F# A B D E'),
    chord('E7b9', 'E2', 'B2', 'G#3 B3 D4 F4', 'G# B D E F'),
    chord('F#o', 'F#2', 'C3', 'E3 A3 C4 E4', 'F# A B C E'),
    chord('B7b9', 'B2', 'F#2', 'D#3 A3 C4 F#4', 'F# A B C D#'),
    chord('A13', 'A2', 'E2', 'G3 B3 C#4 F#4', 'F# A B C# E'),
    chord('Eb^9', 'Eb2', 'Bb2', 'G3 Bb3 D4 F4', 'G Bb C D F'),
  ].map((c) => [c.name, c]),
);

/** 每小節的和弦；兩個就是前後各半小節 */
const A_END = ['C^9', 'Cm69', 'Am9 D13', 'G69'];
const BRIDGE = ['F#o', 'B7b9', 'Em9', 'A13', 'Eb^9', 'Eb^9', 'Am9'];
const BRIGHT = [
  'G^9', 'Em9', 'Am9', 'D13', 'C^9', 'Cm69', 'Bm7 E7b9', 'Am9 D7b9',
  'G^9', 'Em9', 'Am9', 'D13', ...A_END,
  ...BRIDGE, 'D7b9',
  'G^9', 'Em9', 'Am9', 'D13', ...A_END,
];
/** 打烊後與樓管巡場：旋律一個音都沒改，底下的和弦換成 E 小調 */
const NIGHT_END = ['C^9', 'Cm69', 'Am9 B7b9', 'Em9'];
const NIGHT = [
  'Em9', 'C^9', 'Am9', 'B7b9', 'C^9', 'Cm69', 'Bm7 E7b9', 'Am9 B7b9',
  'Em9', 'C^9', 'Am9', 'B7b9', ...NIGHT_END,
  ...BRIDGE, 'B7b9',
  'Em9', 'C^9', 'Am9', 'B7b9', ...NIGHT_END,
];

type Note = readonly [step: number, pitch: string, length: number];

/** 我、看、看、就、好。看穿的字幕與使出一招也唱這五個音 */
export const MOTIF: readonly Note[] = [[2, 'F#4', 2], [4, 'D5', 2], [6, 'B4', 4], [10, 'D5', 2], [12, 'A4', 8]];
const REPLY: readonly Note[] = [[2, 'E4', 2], [4, 'C5', 2], [6, 'A4', 4], [10, 'C5', 2], [12, 'G4', 4]];

/** 旋律，一小節一行 */
export const MELODY: readonly (readonly Note[])[] = [
  MOTIF,
  [[6, 'G4', 2], [8, 'B4', 2], [10, 'A4', 2], [12, 'F#4', 4]],
  REPLY,
  [[0, 'F#4', 6], [8, 'A4', 2], [10, 'B4', 2], [12, 'C5', 2], [14, 'D5', 2]],
  [[0, 'E5', 6], [6, 'D5', 2], [8, 'B4', 4], [12, 'G4', 4]],
  [[0, 'Eb5', 6], [6, 'D5', 2], [8, 'C5', 4], [12, 'A4', 4]],
  [[0, 'D5', 4], [4, 'B4', 2], [6, 'A4', 2], [8, 'G#4', 4], [12, 'B4', 4]],
  [[0, 'C5', 4], [4, 'A4', 2], [6, 'E4', 2], [8, 'F#4', 6]],

  MOTIF,
  [[6, 'G4', 2], [8, 'B4', 2], [10, 'D5', 2], [12, 'F#5', 4]],
  [[2, 'E4', 2], [4, 'C5', 2], [6, 'A4', 4], [10, 'C5', 2], [12, 'E5', 4]],
  [[0, 'D5', 6], [8, 'B4', 2], [10, 'A4', 2], [12, 'B4', 2], [14, 'D5', 2]],
  [[0, 'E5', 6], [6, 'G5', 2], [8, 'E5', 4], [12, 'D5', 4]],
  [[0, 'Eb5', 6], [6, 'G5', 2], [8, 'Eb5', 4], [12, 'C5', 4]],
  [[0, 'B4', 6], [6, 'C5', 2], [8, 'A4', 4], [12, 'F#4', 4]],
  [[0, 'G4', 8]],

  [[0, 'A4', 4], [4, 'C5', 2], [6, 'E5', 6], [12, 'D5', 2], [14, 'C5', 2]],
  [[0, 'D#5', 6], [6, 'C5', 2], [8, 'B4', 4], [12, 'A4', 4]],
  [[0, 'G4', 4], [4, 'B4', 2], [6, 'D5', 6], [12, 'B4', 2], [14, 'D5', 2]],
  [[0, 'C#5', 8], [8, 'B4', 2], [10, 'A4', 2], [12, 'B4', 2]],
  [[0, 'Bb4', 4], [4, 'D5', 2], [6, 'F5', 6], [12, 'Eb5', 2], [14, 'D5', 2]],
  [[0, 'G5', 6], [6, 'F5', 2], [8, 'D5', 4], [12, 'Bb4', 4]],
  [[0, 'C5', 6], [6, 'E5', 2], [8, 'G5', 4], [12, 'E5', 4]],
  [[0, 'F#5', 6], [6, 'Eb5', 2], [8, 'C5', 4], [12, 'A4', 4]],

  MOTIF,
  [[6, 'G4', 2], [8, 'B4', 2], [10, 'D5', 2], [12, 'F#5', 4]],
  REPLY,
  [[0, 'F#4', 6], [8, 'A4', 2], [10, 'B4', 2], [12, 'C5', 2], [14, 'D5', 2]],
  [[0, 'E5', 6], [6, 'G5', 2], [8, 'E5', 4], [12, 'D5', 4]],
  [[0, 'Eb5', 6], [6, 'G5', 2], [8, 'Eb5', 4], [12, 'C5', 4]],
  [[0, 'B4', 6], [6, 'C5', 2], [8, 'A4', 4], [12, 'F#4', 4]],
  [[0, 'G4', 8]],
];

/** 直直走著吃，隔幾秒一口：走一格的時間，加上咬下去變慢多花的 */
const munch = (level: number) => 1 / paceOf(level).shopper + RULES.bite * (1 - RULES.biteSpeed);

interface Style {
  bpm: number;
  /** 移幾個半音 */
  key: number;
  level: number;
  /** 送多少進大廳的殘響 */
  room: number;
  /** 吃東西的音對齊到幾格 */
  grid: number;
}

export const STYLE: Record<Tune, Style> = {
  day: { bpm: 30 / munch(0), key: 0, level: 1, room: 0.16, grid: 1 },
  sale: { bpm: 30 / munch(1), key: 2, level: 1, room: 0.1, grid: 1 },
  closing: { bpm: 15 / munch(2), key: -2, level: 1, room: 0.75, grid: 0.5 },
  duty: { bpm: 30 / munch(0), key: -2, level: 1, room: 0.3, grid: 4 / 3 },
};

export type Part =
  | 'ep' | 'keys' | 'vibe' | 'flute' | 'brass' | 'stab' | 'reed' | 'bass' | 'pizz' | 'talk'
  | 'kick' | 'rim' | 'brush' | 'shake' | 'hat' | 'clap' | 'snap' | 'wood';

/** 一個音。p：MIDI 音高（敲擊樂器不一定用）、len：幾格長、late：比這一格晚幾格 */
export interface Hit { v: Part; p: number; len: number; g: number; late: number }

/** 第幾格是什麼和弦（還沒移調） */
export function chordAt(tune: Tune, step: number): Chord {
  const table = tune === 'day' || tune === 'sale' ? BRIGHT : NIGHT;
  const names = table[Math.floor(step / BAR) % BARS].split(' ');
  return CHORDS[names.length > 1 && step % BAR >= 8 ? names[1] : names[0]];
}

const mod12 = (n: number) => ((n % 12) + 12) % 12;

/** 從 step 起 len 格之內，旋律唱到的音（含前一小節拖過來的） */
function sung(step: number, len: number): number[] {
  const found: number[] = [];
  for (let bar = Math.max(0, Math.floor(step / BAR) - 1); bar * BAR < step + len; bar++) {
    for (const [at, pitch, length] of MELODY[bar % BARS]) {
      const from = bar * BAR + at;
      if (from < step + len && from + length > step) found.push(midi(pitch));
    }
  }
  return found;
}
/** 旋律就在這個音上面半音（或隔八度）時最刺耳，彈琴的人會把那個音讓掉 */
const rubs = (p: number, melody: readonly number[]) => melody.some((m) => mod12(m - p) === 1 || Math.abs(m - p) === 1);

/** 旋律下面墊一個和弦音：至少低三個半音，也不貼著伴奏的音 */
function under(note: number, { comp }: Chord): number {
  for (let p = note - 3; ; p--) {
    if (comp.some((c) => mod12(c - p) === 0) && !comp.some((c) => mod12(c - p) === 1 || mod12(p - c) === 1)) return p;
  }
}

/** 走路低音：根音、三音、五音，最後一步貼近下一個根音 */
function walk(tune: Tune, step: number): number {
  const beat = (step % BAR) / 4;
  const now = chordAt(tune, step);
  const split = chordAt(tune, step - (step % BAR)) !== chordAt(tune, step - (step % BAR) + 8);
  const next = chordAt(tune, step - (step % BAR) + BAR).root;
  if (beat === 0 || (split && beat === 2)) return now.root;
  if (beat === 3) {
    const near = now.fifth > next ? [1, -1, 2, -2] : [-1, 1, -2, 2];
    return next + (near.find((d) => !rubs(next + d, sung(step, 4))) ?? 0);
  }
  const third = now.comp.map((c) => c - 12).find((c) => [3, 4].includes((c - now.root + 24) % 12)) ?? now.fifth;
  return beat === 1 ? (split ? now.fifth : third > now.root + 9 ? third - 12 : third) : now.fifth;
}

/** 這一格要響的音，還沒移調。gone：試吃被吃掉幾成，越多聲部越密 */
export function arrange(tune: Tune, step: number, gone = 0): Hit[] {
  const s = step % BAR;
  const bar = Math.floor(step / BAR) % BARS;
  const round = Math.floor(step / BAR / BARS) % 2;
  const section = bar >> 3;
  const now = chordAt(tune, step);
  const ahead = chordAt(tune, step + 2);
  const split = s === 8 && chordAt(tune, step - 8) !== now;
  const sing = MELODY[bar].filter(([at]) => at === s).map(([, pitch, len]) => ({ p: midi(pitch), len }));
  const hits: Hit[] = [];
  const put = (v: Part, p: number, len: number, g: number, late = 0) => hits.push({ v, p, len, g, late });
  const easy = (notes: readonly number[], len: number) => notes.filter((p) => !rubs(p, sung(step, len)));
  const strum = (c: Chord, len: number, g: number, late = 0) => easy(c.comp, len).forEach((p) => put('ep', p, len, g, late));
  /** 句尾的低音先走到下一個和弦；會卡到旋律就留在原地 */
  const lean = easy([ahead.root], 2)[0] ?? now.root;

  if (tune === 'day') {
    if (s === 0) put('bass', now.root, 5, 1);
    if (s === 6) put('bass', now.fifth, 2, 0.55);
    if (s === 8) put('bass', split ? now.root : now.fifth, 5, 0.8);
    if (s === 14) put('bass', bar % 2 ? lean : now.root, 2, 0.5);

    // 第二輪把切分的兩小節對調，同一首曲子走起來就不一樣
    const odd = (bar + round) % 2 === 1;
    if (section === 2) {
      if (s === 0) strum(now, 9, 0.85);
      if (s === 10) strum(now, 4, 0.6);
    } else if (odd ? s === 4 || s === 10 || s === 14 : s === 0 || s === 6 || s === 12) {
      strum(s === 14 ? ahead : now, s === 14 ? 2 : 4, s === 0 || s === 4 ? 0.9 : 0.68);
    }

    const warm = round > 0 || bar >= 4;
    if (warm && (bar % 2 ? s === 4 || s === 10 : s === 0 || s === 6 || s === 12)) put('rim', 0, 1, 0.8);
    if (s % 2 === 0) put('brush', 0, 1, s % 8 === 4 ? 1 : 0.42);
    if (warm && s % 8 === 0) put('kick', 0, 1, 0.7);
    if (warm && s % 8 === 6) put('kick', 0, 1, 0.4);
    if (bar % 16 === 15 && s >= 8) put('brush', 0, 1, 0.3 + (s - 8) * 0.08);

    const leads: Part[][] = round
      ? [['flute'], ['vibe', 'flute'], ['keys'], ['vibe', 'flute']]
      : [['vibe'], ['flute'], ['flute', 'vibe'], ['vibe', 'flute']];
    for (const { p, len } of sing) {
      leads[section].forEach((v, i) => put(v, i ? under(p, now) : p, i ? Math.min(len, Math.max(1, 14 - s)) : len, i ? 0.5 : 1));
    }
    // 句尾空出來的地方，鐵琴往上跑一串
    if (bar % 16 === 15 && s >= 8 && s % 2 === 0) put('vibe', now.comp[(s - 8) / 2] + 12, 3, 0.55);
  }

  if (tune === 'sale') {
    // 第二輪開頭四小節只剩拍手，大鼓回來時才有「又開始了」的感覺
    const breakdown = round === 1 && bar < 4;
    if (s % 4 === 0 && !breakdown) put('kick', 0, 1, 1);
    if (s % 8 === 4 || (bar % 4 === 3 && s === 14) || (bar % 8 === 7 && s > 12)) put('clap', 0, 1, s % 8 === 4 ? 1 : 0.7);
    put('shake', 0, 1, s % 4 === 2 ? 1 : s % 2 ? 0.35 : 0.6);
    if (s % 4 === 2) put('hat', 0, 1, 0.8);
    const low = now.root > 45 ? now.root - 12 : now.root;
    if (s % 2 === 0) put('bass', s === 14 ? lean : low + (s % 4 ? 12 : 0), 1.5, s % 4 ? 0.7 : 1);
    if (s % 4 === 2) easy(now.comp.slice(1), 1.2).forEach((p) => put('ep', p, 1.2, 0.8));
    const riff = bar % 2 ? { 4: 1.4, 6: 1.4, 10: 3 }[s] : { 0: 2, 8: 1.4 }[s];
    if (riff) easy(now.comp.slice(1), riff).forEach((p) => put('stab', p, riff, bar % 2 ? 0.9 : 0.7));
    for (const { p, len } of sing) {
      if (breakdown) {
        put('vibe', p + 12, len, 0.8);
        put('pizz', p, len, 0.8);
        continue;
      }
      put('brass', p, len, 1);
      if (section % 2) put('brass', under(p, now), len, 0.6);
      if (section >= 2) put('vibe', p + 12, len, 0.5);
    }
  }

  if (tune === 'closing') {
    const deep = now.root > 45 ? now.root - 12 : now.root;
    if (s === 0) put('bass', deep, 13, 1);
    if (split) put('bass', deep, 7, 0.8);
    if ((round || section === 2) && bar % 2 && s === 12) put('bass', now.fifth, 4, 0.5);
    // 動機只在每句的第一、三小節出現，其他時候把位置讓給回音
    const line = section === 2 ? bar % 2 === 0 : bar % 2 === 0 || (section > 0 && bar % 4 === 3);
    for (const { p, len } of sing) {
      if (line && (section < 2 || len >= 6)) put('keys', p, len, bar % 4 === 0 ? 1 : 0.75);
    }
    if (s === 0 && (section === 2 ? bar % 2 === 1 : bar % 4 === 1)) easy(now.comp, 14).forEach((p, i) => put('ep', p, 14, 0.6, i * 0.5));
  }

  if (tune === 'duty') {
    const late = 2 / 3;
    if (s % 4 === 0) put('bass', walk(tune, step), 3.5, s % 8 ? 0.85 : 1);
    if (s % 8 === 4) put('snap', 0, 1, 1);
    if (s % 4 === 0) put('hat', 0, 1, s % 8 ? 0.6 : 0.35);
    if (s % 8 === 6) put('hat', 0, 1, 0.3, late);
    if (bar % 2 && s === 6) strum(now, 1.3, 0.8, late);
    if (bar % 4 === 3 && s === 14) strum(ahead, 1.2, 0.65, late);
    if (bar % 8 === 7 && (s === 8 || s === 12)) put('wood', s === 8 ? 0 : 5, 1, 0.8);
    for (const { p, len } of sing) {
      const off = s % 4 === 2 ? late : 0;
      if (section === 2) put('vibe', p, len, 0.9, off);
      else if (bar % 4 !== 1 || round) put('reed', p - 12, len > 4 ? len * 0.7 : len * 0.55, 1, off);
      if (section === 3 && bar % 2 === 0) put('vibe', p, 1.5, 0.45, off);
    }
  }

  // ── 剩得越少，底下越忙 ──
  if (tune === 'closing') {
    if (gone > 0.45 && s % (gone > 0.82 ? 4 : 8) === 0) put('wood', s % 8 ? 0 : 3, 1, 0.35);
    if (gone > 0.65 && s % 4 === 2) easy([now.comp[((step >> 2) % 2) + 1]], 2).forEach((p) => put('pizz', p, 2, 0.5));
    if (gone > 0.9 && (s % 8 === 0 || s % 8 === 1)) put('kick', 0, 1, s % 8 ? 0.55 : 0.9);
  } else if (tune !== 'duty') {
    if (gone > 0.45 && tune === 'day' && s % 2) put('shake', 0, 1, 0.3 + gone * 0.3);
    if (gone > 0.45 && tune === 'sale' && s % 4 === 0) put('hat', 0, 1, 0.5);
    if (gone > 0.65 && s % 2 === 0) easy([now.comp[[1, 2, 3, 2][(s >> 1) % 4]] + 12], 1).forEach((p) => put('pizz', p, 1, 0.3 + (gone - 0.65)));
    if (gone > 0.82 && s % 4 !== 0) put('wood', s % 2 ? 0 : 5, 1, 0.45);
    if (gone > 0.92 && tune === 'day' && s % 2 === 0 && ![0, 6, 8, 14].includes(s)) put('bass', now.root, 1.5, 0.6);
  }
  return hits;
}

/** 喊價的咬字，一格一個音節，大寫＝喊得比較高。一小節喊、一小節由銅管用動機回答 */
const PATTER = ['ia.ia.iuo.ia.iA.', '...............o', 'oa.oa.iAa.uo.A..', '..............ia'];
/** 殺價時每小節往上喊半音，像價錢一路加上去 */
export function auctionChord(step: number): Chord {
  const up = Math.floor(step / BAR) % 12;
  const base = CHORDS.G69;
  return {
    name: `G69+${up}`,
    root: base.root + up,
    fifth: base.fifth + up,
    comp: base.comp.map((p) => p + up),
    scale: base.scale.map((p) => (p + up) % 12),
  };
}

/** 殺價的叫賣節奏。last：只剩最後兩秒，喊價的人閉嘴，只剩越敲越急的木槌 */
export function auction(step: number, last = false): Hit[] {
  const s = step % BAR;
  const bar = Math.floor(step / BAR);
  const { root, comp } = auctionChord(step);
  const hits: Hit[] = [];
  const put = (v: Part, p: number, len: number, g: number) => hits.push({ v, p, len, g: g * 1.3, late: 0 });
  if (s % 4 === 0) put('kick', 0, 1, 1);
  if (last) {
    put('wood', s % 4 === 0 ? 7 : s % 2 ? 0 : 4, 1, 0.7);
    if (s % 2 === 0) put('bass', root, 1.4, 0.9);
    put('shake', 0, 1, 0.8);
    return hits;
  }
  if (s % 4 === 0) put('clap', 0, 1, s % 8 ? 1 : 0.55);
  if (s % 2) put('shake', 0, 1, 0.7);
  if (s % 2 === 0) put('bass', root + (s % 4 ? 12 : 0), 1.4, 0.95);
  if (bar % 2) for (const [at, pitch, len] of MOTIF) if (at === s) put('brass', midi(pitch) + (bar % 12), Math.min(3, len * 0.8), 0.9);
  if (bar % 2 ? s === 0 || s === 14 : s % 8 === 0 || s === 6) comp.slice(1).forEach((p) => put('stab', p, s === 6 ? 1 : 1.6, 0.75));
  const said = PATTER[bar % 4][s];
  if (said !== '.') put('talk', root + 12 + (said === 'A' ? 7 : said === 'i' ? 4 : 0), 'iaou'.indexOf(said.toLowerCase()), said === 'A' ? 1 : 0.75);
  else put('wood', 2, 1, 0.3);
  return hits;
}

/** 連吃的走法：三度三度往上爬，再三度三度下來 */
const CLIMB = [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 8, 7, 5, 6, 4, 5, 3, 4, 2, 3, 1];

/** 從 from 往上，和得起來的 n 個音。scale 是音級（0～11） */
export function ladder(from: number, n: number, scale: readonly number[]): number[] {
  const notes: number[] = [];
  for (let p = from; notes.length < n; p++) if (scale.includes(mod12(p))) notes.push(p);
  return notes;
}

/** 連吃第 run 口該唱多高。和弦換了梯子也跟著換；走完一輪之後整段高一階。before：上一口，不重複 */
export function bite(run: number, scale: readonly number[], key: number, before?: number): number {
  const rungs = ladder(74 + key, 12, scale.map((p) => mod12(p + key)));
  const at = CLIMB[run % CLIMB.length] + (run >= CLIMB.length ? 1 : 0);
  return rungs[at] === before ? rungs[at + 1] : rungs[at];
}

// ───────────────────────── 樂手 ─────────────────────────

interface Cut { type?: BiquadFilterType; f: number; to?: number; q?: number; in?: number }
interface Shape {
  /** 起音、維持、收尾（秒） */
  a?: number;
  h?: number;
  r?: number;
  g: number;
  pan?: number;
  /** 送多少進殘響 */
  wet?: number;
  cut?: Cut;
}
interface Tone extends Shape { f: number; to?: number; glide?: number; type?: OscillatorType; wobble?: AudioNode; detune?: number }

/** 發票機吐紙：每一行什麼時候開始、響多久（秒），行有長短。收據的動畫也照這份走 */
export const FEED: readonly { at: number; long: number }[] = (() => {
  let at = 0;
  return Array.from({ length: 15 }, (_, i) => {
    const row = { at, long: [0.07, 0.05, 0.085, 0.06][i % 4] };
    at += row.long + 0.045;
    return row;
  });
})();
/** 吐完之後什麼時候撕下來 */
export const TEAR = FEED[14].at + FEED[14].long + 0.135;

/** 同時發聲上限。手機喇叭分不出更多，再多只會糊掉又吃電 */
export const MAX_MUSIC = 30;
export const MAX_FX = 24;

/** 喊價的兩個共振峰：ㄧ、ㄚ、ㄛ、ㄨ */
const VOWELS = [[310, 2300], [820, 1350], [520, 960], [350, 760]];

const EATEN: Record<ClerkId, (say: (o: Tone) => void, grain: (o: Shape, wait?: number) => void) => void> = {
  // 肉乾要嚼、麻糬會黏、鮮乳咕嘟、柳丁噴汁
  jerky: (_, grain) => grain({ r: 0.07, g: 0.34, cut: { type: 'bandpass', f: 1100, to: 600, q: 1.2 } }, 0.05),
  mochi: (say) => say({ f: 250, to: 430, r: 0.08, g: 0.2, a: 0.012 }),
  milk: (say) => say({ f: 420, to: 860, r: 0.06, g: 0.15, a: 0.01 }),
  orange: (_, grain) => grain({ r: 0.06, g: 0.16, cut: { type: 'highpass', f: 5200 } }, 0.02),
};

/** 店員攤位的角落（types 的 Floor.stalls 每層都一樣）；地圖 19×21 */
const MIDDLE = { x: 9, y: 10 };
const stallOf = (at: Spot): ClerkId =>
  at.y < MIDDLE.y ? (at.x < MIDDLE.x ? 'mochi' : 'jerky') : at.x < MIDDLE.x ? 'orange' : 'milk';
const side = (at: Spot) => Math.max(-1, Math.min(1, (at.x - MIDDLE.x) / MIDDLE.x)) * 0.6;

export function createDeck(ctx: BaseAudioContext, out: AudioNode) {
  // ── 線路 ──
  //   樂手 → band.bus → sea（看穿時的海水）→ duck（大音效時讓開）→ out
  //                                                        └→ room → hall → out
  //   音效 → fx → out，要回音的另外送 wet → hall
  const gain = (value: number, to?: AudioNode) => {
    const node = ctx.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  };
  // 30Hz 以下聽不到，只會推著喇叭白動
  const floor = ctx.createBiquadFilter();
  floor.type = 'highpass';
  floor.frequency.value = 30;
  floor.connect(out);
  const hall = ctx.createConvolver();
  hall.buffer = impulse(ctx);
  hall.connect(floor);
  const fx = gain(1, floor);
  const wet = gain(0.55, hall);
  const duck = gain(1, floor);
  const room = gain(0, hall);
  duck.connect(room);
  const sea = ctx.createBiquadFilter();
  sea.type = 'lowpass';
  sea.Q.value = 0.5;
  sea.frequency.value = 20000;
  const lift = gain(1, duck);
  sea.connect(lift);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  let wash = 0;
  let sunk = false;
  const ends = { music: [] as number[], fx: [] as number[] };

  // ── 發聲 ──

  /** 有沒有位子。看的是那個時刻還有幾個在響，離線渲染也算得準 */
  const seat = (kind: 'music' | 'fx', t: number, end: number) => {
    ends[kind] = ends[kind].filter((e) => e > ctx.currentTime);
    if (ends[kind].filter((e) => e > t).length >= (kind === 'music' ? MAX_MUSIC : MAX_FX)) return false;
    ends[kind].push(end);
    return true;
  };

  /** 音源 → 濾波 → 包絡 → 左右 → dest */
  const sing = (source: OscillatorNode | AudioBufferSourceNode, dest: AudioNode, t: number, o: Shape): boolean => {
    const { a = 0.003, h = 0, r = 0.12, g, cut, pan, wet: send } = o;
    const end = t + a + h + r;
    if (!seat(dest === fx ? 'fx' : 'music', t, end)) return false;
    // 先關到 0：音源有時會比包絡早響一個取樣，增益還停在預設的 1，就是「啪」一聲
    const amp = gain(0);
    envelope(amp.gain, t, { attack: a, hold: h, release: r, gain: g });
    let tail: AudioNode = source;
    if (cut) {
      const filter = ctx.createBiquadFilter();
      filter.type = cut.type ?? 'lowpass';
      filter.Q.value = cut.q ?? 0.8;
      filter.frequency.setValueAtTime(cut.f, t);
      if (cut.to) filter.frequency.exponentialRampToValueAtTime(cut.to, cut.in ? t + cut.in : end);
      tail = tail.connect(filter);
    }
    tail = tail.connect(amp);
    if (pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      tail = tail.connect(panner);
    }
    tail.connect(dest);
    if (send) tail.connect(gain(send, wet));
    source.start(t, ...('buffer' in source ? [Math.random() * 1.5] : []));
    source.stop(end + 0.02);
    source.onended = () => tail.disconnect();
    return true;
  };
  const tone = (dest: AudioNode, t: number, o: Tone) => {
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.detune.value = o.detune ?? 0;
    osc.frequency.setValueAtTime(o.f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide ?? (o.a ?? 0.003) + (o.h ?? 0) + (o.r ?? 0.12)));
    o.wobble?.connect(osc.detune);
    sing(osc, dest, t, o);
  };
  const hiss = (dest: AudioNode, t: number, o: Shape) => {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    sing(source, dest, t, o);
  };
  // 調變的那個要用餘弦：用正弦的話，倍率 1 時會多出直流，喇叭被推著不動
  const cosine = ctx.createPeriodicWave([0, 1], [0, 0], { disableNormalization: true });
  /** 調頻的鐘與電鋼琴：倍率決定是琴還是鐘，亮度自己會暗下來 */
  const bell = (dest: AudioNode, t: number, o: Tone & { ratio: number; bright: number }) => {
    const mod = ctx.createOscillator();
    const depth = ctx.createGain();
    const r = o.r ?? 1;
    mod.setPeriodicWave(cosine);
    mod.frequency.value = o.f * o.ratio;
    depth.gain.setValueAtTime(o.f * o.ratio * o.bright, t);
    depth.gain.exponentialRampToValueAtTime(o.f * o.ratio * o.bright * 0.05, t + Math.min(r, 0.9) * 0.7);
    const car = ctx.createOscillator();
    car.frequency.value = o.f;
    mod.connect(depth).connect(car.frequency);
    if (!sing(car, dest, t, o)) return;
    const end = t + (o.a ?? 0.003) + (o.h ?? 0) + r + 0.02;
    mod.start(t);
    mod.stop(end);
    mod.onended = () => depth.disconnect();
  };

  // ── 樂隊 ──

  const createBand = (tune: Tune, t0: number) => {
    const bus = gain(STYLE[tune].level, sea);
    const lfos: OscillatorNode[] = [];
    const lfo = (rate: number, amount: number) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = rate;
      osc.start(t0);
      lfos.push(osc);
      return osc.connect(gain(amount));
    };
    const strip = (pan: number, level = 1) => {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(bus);
      return { in: gain(level, panner), pan: panner.pan };
    };
    const comp = strip(-0.42);
    const vibe = strip(0.5);
    const lead = strip(0.16);
    const counter = strip(-0.6);
    const center = strip(0);
    const left = strip(-0.65);
    const right = strip(0.65);
    // 電鋼琴的老毛病：聲音在兩顆喇叭之間晃
    lfo(4.3, 0.34).connect(comp.pan);
    lfo(5.1, 0.22).connect(vibe.in.gain);
    const vibrato = lfo(5.4, 9);

    if (tune === 'closing') {
      // 打烊後沒有人擋，聲音撞到對面的牆才回來，一左一右
      const gap = (60 / STYLE.closing.bpm / 4) * 3;
      const [near, far] = [0, 1].map((i) => {
        const delay = ctx.createDelay(2);
        delay.delayTime.value = gap;
        const panner = ctx.createStereoPanner();
        panner.pan.value = i ? 0.75 : -0.75;
        delay.connect(panner).connect(bus);
        return delay;
      });
      const dull = ctx.createBiquadFilter();
      dull.frequency.value = 1500;
      lead.in.connect(gain(0.42, dull));
      dull.connect(near);
      near.connect(gain(0.6, far));
      far.connect(gain(0.5, near));
    }

    const late = tune === 'closing';
    const players: Record<Part, (t: number, p: number, d: number, g: number) => void> = {
      ep: (t, p, d, g) => bell(comp.in, t, { f: freq(p), ratio: 1, bright: 0.85 * g, g: (late ? 0.085 : 0.11) * g, h: 0.01, r: Math.max(0.35, d * 1.5) }),
      keys: (t, p, d, g) => {
        bell(lead.in, t, { f: freq(p), ratio: 1, bright: 1.1 * g, g: 0.2 * g, h: 0.02, r: Math.max(0.6, d * (late ? 2 : 1.6)) });
        tone(lead.in, t, { f: freq(p) * 6, r: 0.07, g: 0.016 * g });
      },
      vibe: (t, p, d, g) => {
        tone(vibe.in, t, { f: freq(p), g: 0.15 * g, h: 0.02, r: Math.max(0.7, d * 1.8) });
        tone(vibe.in, t, { f: freq(p) * 4, g: 0.03 * g, r: 0.22 });
      },
      flute: (t, p, d, g) => {
        tone(lead.in, t, { type: 'triangle', f: freq(p), g: 0.12 * g, a: 0.045, h: Math.max(0.03, d - 0.08), r: 0.13, wobble: vibrato, cut: { f: freq(p) * 4 } });
        hiss(lead.in, t, { g: 0.02 * g, a: 0.03, h: d * 0.5, r: 0.1, cut: { type: 'bandpass', f: freq(p) * 2, q: 2 } });
      },
      brass: (t, p, d, g) => {
        for (const detune of [-6, 7]) {
          tone(detune < 0 ? lead.in : counter.in, t, {
            type: 'sawtooth', f: freq(p), detune, g: 0.062 * g, a: 0.022, h: Math.max(0.03, d * 0.85 - 0.06), r: 0.09, wobble: vibrato,
            cut: { f: 750, to: 2900, in: 0.07, q: 0.9 },
          });
        }
      },
      stab: (t, p, d, g) =>
        tone(counter.in, t, { type: 'sawtooth', f: freq(p), g: 0.085 * g, a: 0.008, h: Math.max(0.01, d * 0.7 - 0.05), r: 0.08, cut: { f: 2800, to: 900, q: 1 } }),
      reed: (t, p, d, g) =>
        tone(lead.in, t, { type: 'square', f: freq(p), g: 0.075 * g, a: 0.014, h: Math.max(0.02, d - 0.03), r: 0.06, cut: { f: 1500, to: 800, q: 1.2 } }),
      // 鋸齒波留一點高頻：手機喇叭放不出 100Hz，靠泛音才聽得到低音在走
      bass: (t, p, d, g) => {
        const f = freq(p);
        tone(center.in, t, { type: 'sawtooth', f, g: (late ? 0.125 : 0.17) * g, a: late ? 0.02 : 0.006, h: d * 0.45, r: d * 0.55 + 0.05, cut: { f: f * (late ? 9 : 12), to: f * (late ? 2.6 : 3.4), in: 0.22, q: 0.9 } });
        if (tune === 'duty') hiss(center.in, t, { g: 0.035 * g, r: 0.025, cut: { type: 'bandpass', f: 1300, q: 1 } });
      },
      pizz: (t, p, _, g) => tone(counter.in, t, { type: 'triangle', f: freq(p), g: 0.26 * g, a: 0.002, r: 0.16 }),
      talk: (t, p, vowel, g) => {
        const [low, high] = VOWELS[vowel];
        tone(lead.in, t, { type: 'sawtooth', f: freq(p), to: freq(p) * 0.94, g: 0.6 * g, a: 0.006, h: 0.035, r: 0.035, cut: { type: 'bandpass', f: low, q: 4 } });
        tone(lead.in, t, { type: 'sawtooth', f: freq(p), to: freq(p) * 0.94, g: 0.42 * g, a: 0.006, h: 0.03, r: 0.035, cut: { type: 'bandpass', f: high, q: 6 } });
      },
      kick: (t, _, __, g) => tone(center.in, t, { f: tune === 'day' ? 105 : 150, to: 46, glide: 0.09, g: (tune === 'sale' ? 0.34 : 0.24) * g, a: 0.002, r: 0.16 }),
      rim: (t, _, __, g) => {
        tone(left.in, t, { type: 'triangle', f: 1720, to: 1500, g: 0.13 * g, a: 0.001, r: 0.035 });
        tone(left.in, t, { f: 640, g: 0.09 * g, a: 0.001, r: 0.04 });
      },
      brush: (t, _, __, g) => hiss(right.in, t, { g: 0.19 * g, a: 0.014, r: 0.1, cut: { type: 'bandpass', f: 5200, to: 3600, q: 0.6 } }),
      shake: (t, _, __, g) => hiss(right.in, t, { g: 0.085 * g, a: 0.008, r: 0.045, cut: { type: 'highpass', f: 6500 } }),
      hat: (t, _, __, g) => hiss(left.in, t, { g: 0.1 * g, a: 0.002, r: tune === 'duty' ? 0.11 : 0.07, cut: { type: 'highpass', f: 7600 } }),
      clap: (t, _, __, g) => {
        // 一群人拍手不會同時到
        [0, 0.011, 0.023].forEach((wait, i) => hiss(i % 2 ? left.in : right.in, t + wait, { g: 0.34 * g, a: 0.001, r: i === 2 ? 0.13 : 0.02, cut: { type: 'bandpass', f: 1500 + i * 180, q: 1.1 } }));
      },
      snap: (t, _, __, g) => {
        hiss(right.in, t, { g: 0.95 * g, a: 0.001, r: 0.055, cut: { type: 'bandpass', f: 2350, q: 3 } });
        tone(right.in, t, { type: 'triangle', f: 1900, to: 1250, g: 0.13 * g, a: 0.001, r: 0.03 });
      },
      wood: (t, p, _, g) => tone(left.in, t, { f: 760 * 2 ** (p / 12), g: 0.24 * g, a: 0.001, r: 0.05 }),
    };

    return {
      tune,
      play(hits: readonly Hit[], t: number, sixteenth: number, key: number) {
        for (const { v, p, len, g, late: wait } of hits) players[v](t + wait * sixteenth, p + key, v === 'talk' ? len : len * sixteenth, g);
      },
      /** 淡出，回傳什麼時候可以拆線 */
      leave(t: number) {
        bus.gain.setTargetAtTime(0, t, 0.08);
        for (const osc of lfos) osc.stop(t + 0.8);
      },
      cut: () => bus.disconnect(),
    };
  };
  let band: ReturnType<typeof createBand> | null = null;

  // ── 音效 ──

  const scale = { now: CHORDS.G69.scale, key: 0 };
  const climb = (from: number, n: number) => ladder(from + scale.key, n, scale.now.map((p) => mod12(p + scale.key)));
  const inKey = (p: number) => climb(p, 1)[0];
  const marimba = (t: number, p: number, g: number, pan = 0, wetness = 0.12) => {
    tone(fx, t, { f: freq(p), g, a: 0.002, r: 0.3, pan, wet: wetness });
    tone(fx, t, { f: freq(p) * 3.93, g: g * 0.3, a: 0.001, r: 0.05, pan });
  };
  const chime = (t: number, p: number, g: number, pan = 0, r = 0.9) =>
    bell(fx, t, { f: freq(p), ratio: 3.5, bright: 0.28, g, r, pan, wet: 0.25 });
  const horn = (t: number, p: number, g: number, h: number, pan = 0) =>
    tone(fx, t, { type: 'sawtooth', f: freq(p), g, a: 0.016, h, r: 0.14, pan, wet: 0.15, cut: { f: 700, to: 2700, in: 0.07, q: 0.9 } });
  const gavel = (t: number, g: number, pan = 0) => {
    tone(fx, t, { type: 'triangle', f: 520, to: 300, g: 0.5 * g, a: 0.001, r: 0.09, pan, wet: 0.3 });
    tone(fx, t, { f: 170, to: 62, glide: 0.08, g: 0.6 * g, a: 0.001, r: 0.15, pan });
    hiss(fx, t, { g: 0.4 * g, a: 0.001, r: 0.03, pan, cut: { type: 'bandpass', f: 1900, q: 0.8 } });
  };
  const thud = (t: number, f: number, g: number, r = 0.16, pan = 0) => {
    tone(fx, t, { f, to: f * 0.4, glide: r * 0.5, g, a: 0.001, r, pan });
    hiss(fx, t, { g: g * 0.45, a: 0.001, r: r * 0.5, pan, cut: { f: f * 10, to: f * 2 } });
  };
  const rustle = (t: number, n: number, g: number, pan = 0) => {
    for (let i = 0; i < n; i++) {
      hiss(fx, t + i * 0.045 + Math.random() * 0.02, { g: g * (0.6 + Math.random() * 0.4), a: 0.004, r: 0.04, pan, cut: { type: 'bandpass', f: 2600 + Math.random() * 2600, q: 1.1 } });
    }
  };

  /** 連吃幾口、上一口什麼時候、唱到哪 */
  const mouth = { run: 0, at: -9, note: 0 };
  const caption = { n: 0, at: -9 };
  let card = 0;

  const sfx = {
    /** 吃一口：咬的聲音立刻響，唱的那個音對到拍子上（toneAt） */
    eat(t: number, at: Spot, toneAt = t) {
      mouth.run = t - mouth.at > 0.5 ? 0 : mouth.run + 1;
      mouth.at = t;
      const pan = side(at);
      const k = mouth.run % 3;
      hiss(fx, t, { g: 0.8, a: 0.002, r: [0.035, 0.045, 0.03][k], pan, cut: { type: 'bandpass', f: [3300, 2500, 4000][k], to: [1900, 1400, 2400][k], q: 0.8 } });
      hiss(fx, t + [0.03, 0.022, 0.038][k], { g: 0.45, a: 0.001, r: 0.04, pan, cut: { type: 'bandpass', f: [2100, 1700, 2700][k], q: 1 } });
      tone(fx, t, { f: 330, to: 170, g: 0.3, a: 0.001, r: 0.05, pan });
      EATEN[stallOf(at)]((o) => tone(fx, t + 0.015, { ...o, pan }), (o, wait = 0) => hiss(fx, t + wait, { ...o, a: 0.001, pan }));
      mouth.note = bite(mouth.run, scale.now, scale.key, mouth.note);
      marimba(toneAt, mouth.note, 0.25, pan * 0.5);
    },
    coupon(t: number, at: Spot) {
      const pan = side(at);
      for (let i = 0; i < 6; i++) hiss(fx, t + i * 0.022, { g: 0.3 + i * 0.05, a: 0.002, r: 0.03, pan, cut: { type: 'bandpass', f: 2600 + i * 450, q: 0.7 } });
      gavel(t + 0.13, 0.8);
      hiss(fx, t + 0.13, { g: 0.26, a: 0.02, r: 0.55, wet: 0.3, cut: { type: 'bandpass', f: 4200, to: 260, q: 0.8 } });
      climb(67, 7).forEach((p, i) => chime(t + 0.16 + i * 0.045, p, 0.13 + i * 0.016, (i - 3) * 0.18, i === 6 ? 0.9 : 0.4));
    },
    /** 成交，一個比一個爽：木槌 → 多幾個音 → 加銅管 → 全部一起 */
    deal(t: number, at: Spot, count: number) {
      const n = Math.max(1, Math.min(4, count));
      const pan = side(at);
      gavel(t, 1 + n * 0.06, pan);
      const run = climb(70 + n * 2, n * 2 + 1);
      run.forEach((p, i) => chime(t + 0.07 + i * 0.05, p, 0.21, pan + (i / run.length - 0.5) * 0.6, i === run.length - 1 ? 1.1 : 0.35));
      if (n >= 2) hiss(fx, t + 0.06, { g: 0.07 * n, a: 0.004, r: 0.18 * n, wet: 0.2, cut: { type: 'highpass', f: 6200 } });
      if (n >= 3) climb(60, 3).forEach((p, i) => horn(t + 0.1, p, 0.085, n === 4 ? 0.1 : 0.28, (i - 1) * 0.4));
      if (n === 4) {
        gavel(t + 0.16, 1.05, pan);
        climb(64, 4).forEach((p, i) => horn(t + 0.3, p, 0.1, 0.5, (i - 1.5) * 0.35));
        thud(t + 0.3, 130, 0.6, 0.4);
      }
    },
    /** 被攔下：撞到人、一聲「欸——」往下掉、紙袋塞過來 */
    caught(t: number, at: Spot) {
      const pan = side(at);
      thud(t, 210, 0.75, 0.17, pan);
      tone(fx, t, { type: 'triangle', f: 520, to: 360, g: 0.2, a: 0.001, r: 0.14, pan });
      [[0.16, 62, 0.13], [0.36, 58, 0.34]].forEach(([wait, p, h]) => {
        tone(fx, t + wait, { type: 'sawtooth', f: freq(inKey(p)), to: freq(inKey(p)) * 0.94, g: 0.2, a: 0.02, h, r: 0.1, wet: 0.15, cut: { f: 500, to: 1500, in: 0.1, q: 3 } });
      });
      rustle(t + 0.62, 7, 0.2, pan);
    },
    special(t: number, at: Spot, kind: number) {
      const pan = side(at);
      hiss(fx, t, { g: 0.45, a: 0.001, r: 0.06, pan, cut: { type: 'bandpass', f: 2200, to: 900, q: 0.8 } });
      tone(fx, t + 0.05, { f: 260, to: 120, g: 0.3, r: 0.1, pan });
      climb(72 + kind * 2, 5).forEach((p, i) => chime(t + 0.09 + [0, 1, 2, 4, 5][i] * 0.06, p, 0.19, pan * 0.5, i === 4 ? 1 : 0.4));
    },
    specialOut(t: number, at: Spot) {
      [76, 71].forEach((p, i) => tone(fx, t + i * 0.13, { f: freq(inKey(p)), g: 0.15, a: 0.01, r: 0.2, pan: side(at), wet: 0.2 }));
    },
    /** 四雙鞋一起煞車。出動時往上叫，回去顧攤往下 */
    turn(t: number, up: boolean) {
      [-0.5, 0.45, -0.15].forEach((pan, i) =>
        tone(fx, t + i * 0.05, { type: 'triangle', f: up ? 1350 + i * 170 : 1750 - i * 170, to: up ? 1950 + i * 170 : 1250 - i * 150, g: 0.11, a: 0.006, r: 0.055, pan, wet: 0.2 }),
      );
      [0, 0.09].forEach((wait) => thud(t + wait, 190, 0.26, 0.07));
    },
    fooled: (t: number, at: Spot) => tone(fx, t, { f: 480, to: 800, glide: 0.16, g: 0.075, a: 0.02, h: 0.06, r: 0.08, pan: side(at), wet: 0.3 }),
    /** 看穿一招：把「我看看就好」唱完整，最後一個音亮起來 */
    trick(t: number) {
      MOTIF.forEach(([step, pitch], i) => chime(t + (step - 2) * 0.046, midi(pitch) + 12 + scale.key, 0.25, (i - 2) * 0.22, i === 4 ? 1.4 : 0.4));
      ['D4', 'F#4', 'B4'].forEach((p) => bell(fx, t + 0.46, { f: freq(midi(p) + scale.key), ratio: 1, bright: 0.8, g: 0.12, r: 1.3, wet: 0.3 }));
    },
    /** 第一次、第二次……最後兩秒的敲桌 */
    hurry(t: number) {
      [0, 0.5, 1, 1.5].forEach((wait, i) => tone(fx, t + wait, { type: 'triangle', f: 620 * 2 ** (i / 6), g: 0.45 + i * 0.07, a: 0.001, r: 0.08, wet: 0.25 }));
    },
    cleared(t: number) {
      ['F#5', 'D6', 'B5', 'D6', 'G6'].forEach((p, i) => chime(t + [0, 0.11, 0.22, 0.4, 0.52][i], midi(p) + scale.key, 0.16, (i - 2) * 0.2, i === 4 ? 1.5 : 0.4));
      ['G3', 'B3', 'D4', 'E4', 'A4'].forEach((p, i) => bell(fx, t + 0.52 + i * 0.012, { f: freq(midi(p) + scale.key), ratio: 1, bright: 0.9, g: 0.1, r: 1.6, wet: 0.3 }));
      tone(fx, t + 0.52, { type: 'sawtooth', f: freq(midi('G2') + scale.key), g: 0.2, h: 0.5, r: 0.7, cut: { f: 900, to: 260 } });
    },
  } satisfies Record<string, (t: number, ...rest: never[]) => void>;

  const cues: Record<CueName, (t: number) => void> = {
    start(t) {
      hiss(fx, t, { g: 0.34, a: 0.16, r: 0.14, wet: 0.2, cut: { type: 'bandpass', f: 600, to: 4200, q: 1.1 } });
      ['F#4', 'D5'].forEach((p, i) => marimba(t + 0.06 + i * 0.11, midi(p) + scale.key, 0.3, i ? 0.2 : -0.2, 0.3));
      thud(t + 0.17, 150, 0.35, 0.14);
    },
    /** 1.2 秒：動機倒著唱、起音在後面，像錄音帶往回捲，越捲越快 */
    rewind(t) {
      const back = [...MOTIF].reverse().map(([, pitch]) => midi(pitch));
      let at = 0;
      for (let i = 0; at < 1.08; i++) {
        const d = 0.13 - at * 0.07;
        tone(fx, t + at, { type: 'triangle', f: freq(back[i % 5] + 12 + scale.key), to: freq(back[i % 5] + 15 + scale.key), g: 0.24, a: d * 0.85, r: 0.012, pan: Math.sin(i * 1.3) * 0.5 });
        at += d;
      }
      hiss(fx, t, { g: 0.24, a: 0.5, h: 0.58, r: 0.06, cut: { type: 'bandpass', f: 500, to: 3800, q: 2.2 } });
      tone(fx, t + 1.14, { type: 'triangle', f: 900, to: 420, g: 0.24, a: 0.001, r: 0.05 });
    },
    /** 五排燈，喀、喀、喀：每排一個開關，由左到右，最後變壓器嗡一聲停掉 */
    'lights-out'(t) {
      for (let i = 0; i < 5; i++) {
        const at = t + i * 0.14;
        const pan = -0.7 + i * 0.35;
        tone(fx, at, { type: 'triangle', f: 1250 - i * 130, to: 420, g: 0.5, a: 0.001, r: 0.03, pan, wet: 0.7 });
        hiss(fx, at, { g: 0.7, a: 0.001, r: 0.028, pan, wet: 0.7, cut: { type: 'bandpass', f: 2300 - i * 220, q: 1 } });
        tone(fx, at + 0.004, { f: 230 - i * 16, to: 85, g: 0.42, a: 0.001, r: 0.09, pan, wet: 0.5 });
      }
      tone(fx, t + 0.56, { type: 'sawtooth', f: 120, to: 38, g: 0.12, a: 0.02, h: 0.1, r: 0.8, wet: 0.5, cut: { f: 900, to: 120 } });
    },
    'lights-on'(t) {
      for (let i = 0; i < 3; i++) {
        tone(fx, t + i * 0.07, { type: 'triangle', f: 900 + i * 260, to: 620, g: 0.5, a: 0.001, r: 0.03, pan: i * 0.4 - 0.4, wet: 0.4 });
        hiss(fx, t + i * 0.07, { g: 0.6, a: 0.001, r: 0.03, pan: i * 0.4 - 0.4, cut: { type: 'bandpass', f: 2400 + i * 400, q: 1 } });
      }
      // 日光燈閃兩下才亮
      [0.16, 0.24, 0.31].forEach((wait, i) => tone(fx, t + wait, { type: 'sawtooth', f: 240, g: 0.26, a: 0.004, h: i === 2 ? 0.14 : 0.01, r: 0.03, cut: { type: 'bandpass', f: 2000, q: 1.5 } }));
    },
    /** 一句字幕一個音，連著看完剛好把動機唱一遍 */
    caption(t) {
      if (t - caption.at > 8) caption.n = 0;
      caption.at = t;
      const p = midi(MOTIF[caption.n++ % MOTIF.length][1]) + scale.key;
      bell(fx, t, { f: freq(p), ratio: 1, bright: 0.7, g: 0.2, r: 1.1, wet: 0.5 });
      tone(fx, t, { type: 'triangle', f: 1900, to: 1300, g: 0.04, a: 0.001, r: 0.02 });
    },
    /** 百元鈔拍著翅膀飛走，越飛越遠 */
    bill(t) {
      let at = 0;
      for (let i = 0; i < 11; i++) {
        hiss(fx, t + at, { g: 0.9 * (1 - i / 13), a: 0.008, r: 0.034, pan: -0.1 + i * 0.08, wet: 0.1 + i * 0.03, cut: { type: 'bandpass', f: 1300 + i * 230, q: 1.3 } });
        at += 0.085 - i * 0.004;
      }
      tone(fx, t + 0.05, { f: 620, to: 1500, glide: 0.6, g: 0.09, a: 0.1, h: 0.25, r: 0.25, pan: 0.4, wet: 0.3 });
    },
    /** 電梯門：滑過來、合上 */
    door(t) {
      hiss(fx, t, { g: 0.34, a: 0.12, h: 0.26, r: 0.14, wet: 0.2, cut: { f: 900, to: 520, q: 0.7 } });
      hiss(fx, t, { g: 0.16, a: 0.1, h: 0.3, r: 0.1, cut: { type: 'bandpass', f: 3100, to: 2300, q: 3 } });
      tone(fx, t, { type: 'sawtooth', f: 74, to: 62, g: 0.15, a: 0.1, h: 0.3, r: 0.12, cut: { f: 420 } });
      [-0.25, 0.25].forEach((pan, i) => thud(t + 0.5 + i * 0.012, 165, 0.42, 0.14, pan));
    },
    ding(t) {
      bell(fx, t, { f: freq(midi('D6') + scale.key), ratio: 2.76, bright: 0.22, g: 0.3, r: 1.7, wet: 0.35 });
      tone(fx, t, { f: freq(midi('D5') + scale.key), g: 0.09, a: 0.002, r: 0.7 });
    },
    /** 發票機：一行一行吐，行有長短，最後撕下來 */
    print(t) {
      FEED.forEach(({ at, long }, i) => {
        tone(fx, t + at, { type: 'square', f: 205 + (i % 3) * 14, g: 0.1, a: 0.003, h: long, r: 0.008, pan: -0.1, cut: { type: 'bandpass', f: 1700, q: 1 } });
        hiss(fx, t + at, { g: 0.3, a: 0.003, h: long, r: 0.008, pan: 0.1, cut: { type: 'bandpass', f: 3900, q: 1.6 } });
      });
      for (let i = 0; i < 5; i++) hiss(fx, t + TEAR + i * 0.02, { g: 0.42 + i * 0.08, a: 0.002, r: 0.03, cut: { type: 'bandpass', f: 2600 + i * 500, q: 0.7 } });
    },
    stamp(t) {
      tone(fx, t, { type: 'triangle', f: 1500, to: 900, g: 0.12, a: 0.001, r: 0.02 });
      thud(t + 0.07, 185, 0.7, 0.19);
      hiss(fx, t + 0.07, { g: 0.8, a: 0.001, r: 0.06, wet: 0.3, cut: { type: 'bandpass', f: 1200, q: 0.8 } });
      tone(fx, t + 0.07, { type: 'triangle', f: 640, to: 380, g: 0.3, a: 0.001, r: 0.05 });
      hiss(fx, t + 0.25, { g: 0.08, a: 0.01, r: 0.05, cut: { type: 'bandpass', f: 3200, q: 1 } });
    },
    /** 換口令卡：翻牌加一個音，四張四個音 */
    card(t) {
      hiss(fx, t, { g: 0.65, a: 0.002, r: 0.04, cut: { type: 'bandpass', f: 4600, to: 1900, q: 0.9 } });
      marimba(t + 0.02, midi(['F#4', 'D5', 'B4', 'A4'][card++ % 4]) + scale.key, 0.28);
    },
    /** 特賣擺出來了：往上叮兩聲，小小的。收走的時候是同兩個音往下 */
    treat(t) {
      [71, 76].forEach((p, i) => chime(t + i * 0.11, inKey(p), 0.13, i * 0.2 - 0.1, i ? 0.8 : 0.3));
    },
    /** 錢包空了：動機倒著走回去，停在一個沒解決的和弦 */
    over(t) {
      ['A4', 'D5', 'B4', 'D5', 'F#4'].forEach((p, i) =>
        bell(fx, t + [0, 0.24, 0.48, 0.78, 1.1][i], { f: freq(midi(p) + scale.key), ratio: 1, bright: 0.9, g: 0.2, r: i === 4 ? 2 : 0.7, wet: 0.45 }),
      );
      ['G3', 'B3', 'D4'].forEach((p) => bell(fx, t + 1.1, { f: freq(midi(p) + scale.key), ratio: 1, bright: 0.6, g: 0.1, r: 2, wet: 0.4 }));
      tone(fx, t + 1.1, { type: 'sawtooth', f: freq(midi('E2') + scale.key), g: 0.2, a: 0.01, h: 0.3, r: 1.3, cut: { f: 700, to: 200 } });
    },
    /** 攔到了：動機接上去、停在主音，旁邊三下拍手 */
    win(t) {
      ['F#4', 'D5', 'B4', 'D5', 'G5'].forEach((p, i) => {
        const at = t + [0, 0.13, 0.26, 0.46, 0.6][i];
        const h = i === 4 ? 0.34 : 0.06;
        horn(at, midi(p) + scale.key, 0.15, h, -0.15);
        horn(at, inKey(midi(p) - 4), 0.09, h, 0.3);
      });
      ['G3', 'B3', 'D4'].forEach((p) => horn(t + 0.6, midi(p) + scale.key, 0.06, 0.32));
      thud(t + 0.6, 130, 0.55, 0.3);
      hiss(fx, t + 0.6, { g: 0.14, a: 0.003, r: 0.9, wet: 0.2, cut: { type: 'highpass', f: 6000 } });
      [1.08, 1.24, 1.4].forEach((wait, i) => hiss(fx, t + wait, { g: 0.75, a: 0.001, r: 0.09, pan: i * 0.3 - 0.3, wet: 0.3, cut: { type: 'bandpass', f: 1500, q: 1.1 } }));
    },
    /** 沒攔到：句子往下滑，客人拍拍肚子走掉 */
    lose(t) {
      ['D5', 'B4', 'Bb4', 'A4', 'G4'].forEach((p, i) =>
        tone(fx, t + i * 0.17, { type: 'square', f: freq(midi(p) - 12 + scale.key), g: 0.13, a: 0.015, h: i === 4 ? 0.3 : 0.08, r: 0.1, wet: 0.2, cut: { f: 1500, to: 700, q: 1.2 } }),
      );
      [1.25, 1.43].forEach((wait) => {
        tone(fx, t + wait, { f: 300, to: 120, g: 0.45, a: 0.002, r: 0.13 });
        hiss(fx, t + wait, { g: 0.14, a: 0.001, r: 0.03, cut: { type: 'bandpass', f: 800, q: 0.8 } });
      });
    },
  };

  return {
    sfx,
    cue: (name: CueName, t: number) => cues[name](t),
    /** 這一格要響的音。換了曲子就換一組樂手，舊的淡出 */
    play(tune: Tune, hits: readonly Hit[], now: Chord, t: number, sixteenth: number) {
      if (band?.tune !== tune) {
        this.silence(t);
        band = createBand(tune, t);
        wash = STYLE[tune].room;
        this.dive(sunk, t, 0.01);
      }
      scale.now = now.scale;
      scale.key = STYLE[tune].key;
      band.play(hits, t, sixteenth, scale.key);
    },
    /** 配樂淡出。回傳舊樂隊，等聲音散了再拆 */
    silence(t: number) {
      const old = band;
      band = null;
      old?.leave(t);
      if (old && ctx instanceof AudioContext) setTimeout(old.cut, 1000);
    },
    /** 看穿：整首潛到水裡。高頻先沒、回音漫上來；浮起來時反過來 */
    dive(on: boolean, t: number, seconds = 0.45) {
      sunk = on;
      sea.frequency.setTargetAtTime(on ? 640 : 20000, t, seconds / 3);
      lift.gain.setTargetAtTime(on ? 0.95 : 1, t, seconds / 3);
      room.gain.setTargetAtTime(on ? Math.max(0.5, wash) : wash, t, seconds / 2);
    },
    /** 大音效時配樂讓開 */
    duck(level: number, seconds: number, t: number) {
      duck.gain.cancelScheduledValues(t);
      duck.gain.setTargetAtTime(level, t, 0.025);
      duck.gain.setTargetAtTime(1, t + seconds, 0.25);
    },
    /** 現在同時有幾個在響 */
    voices: (t: number) => ends.music.filter((e) => e > t).length + ends.fx.filter((e) => e > t).length,
    close(t: number) {
      this.silence(t);
      for (const node of [fx, wet, room]) node.gain.setTargetAtTime(0, t, 0.02);
      setTimeout(() => [floor, hall, fx, duck, room, wet, sea, lift].forEach((node) => node.disconnect()), 200);
    },
  };
}

/** 百貨大廳的殘響：2.8 秒，高頻先被地毯和衣服吃掉 */
function impulse(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, rate * 2.8, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      low += (Math.random() * 2 - 1 - low) * (0.6 * Math.exp(-t * 2.2) + 0.05);
      data[i] = low * Math.exp(-t * 2.4) * Math.min(1, t / 0.012);
    }
  }
  return buffer;
}

// ───────────────────────── 接到遊戲 ─────────────────────────

/** 音效離拍子太遠就不等了，免得覺得按鍵遲鈍 */
const PATIENCE = 0.085;

export function createSound(): Sound {
  let deck: ReturnType<typeof createDeck> | null = null;
  let tune: Tune | null = null;
  let mood = { left: 0, haggle: 0, xray: false };
  let total = 0;
  let step = 0;
  /** 殺價唱到第幾格；null＝沒在殺價 */
  let hot: number | null = null;
  /** 最近排出去的一格，音效對拍用 */
  let beat: { at: number; every: number } | null = null;
  let dived = false;
  const resume: Partial<Record<Tune, number>> = {};
  const played = new Map<string, number>();

  /** 還沒解鎖、切走了、靜音時是 null */
  const ready = () => {
    const { ctx, out } = kit;
    if (!ctx || !out || ctx.state !== 'running' || kit.muted) return null;
    return (deck ??= createDeck(ctx, out));
  };
  /** 靜音或還沒解鎖時可能錯過開關，所以每次都對一下 */
  const soak = (player: ReturnType<typeof createDeck>) => {
    if (dived === mood.xray) return;
    dived = mood.xray;
    player.dive(dived, kit.ctx!.currentTime);
  };
  const gone = () => (total ? 1 - mood.left / total : 0);
  const pace = () => {
    if (!tune) return 100;
    // 打烊後的慢歌遇到殺價要翻一倍，喊價才喊得起來
    if (hot !== null) return STYLE[tune].bpm * (tune === 'closing' ? 2 : 1);
    return STYLE[tune].bpm * (1 + 0.06 * Math.max(0, gone() * 2 - 1));
  };
  /** 停在半句的話，下次從下一句開頭唱 */
  const phrase = (at: number) => Math.ceil(at / PHRASE) * PHRASE;

  const music = kit.sequence({
    play(_, at) {
      if (!tune) return;
      if (mood.haggle > 0) hot ??= 0;
      else if (hot !== null) {
        hot = null;
        step = phrase(step);
      }
      music.bpm = pace();
      const sixteenth = 60 / music.bpm / 4;
      const player = ready();
      if (player) {
        soak(player);
        const calling = hot !== null;
        const now = calling ? auctionChord(hot!) : chordAt(tune, step);
        player.play(tune, calling ? auction(hot!, mood.haggle < RULES.hurry) : arrange(tune, step, gone()), now, at, sixteenth);
        beat = { at, every: sixteenth * (calling ? 1 : STYLE[tune].grid) };
      }
      if (hot !== null) hot++;
      else step++;
    },
  });

  /** 對到最近的拍子：剛過一點點就現在響，快到了就等一下 */
  const onBeat = (t: number) => {
    if (!beat || !music.playing) return t;
    const next = beat.at + Math.ceil((t - beat.at) / beat.every - 0.25) * beat.every;
    return next - t > PATIENCE ? t : Math.max(t, next);
  };
  /** 快轉看戲時事件會擠成一團，同一種隔太近就略過 */
  const gate = (name: string, seconds: number, t: number) => {
    if (t - (played.get(name) ?? -9) < seconds) return false;
    played.set(name, t);
    return true;
  };

  return {
    scene(next) {
      if (next === tune) return;
      if (tune) resume[tune] = phrase(step) % (BAR * BARS * 2);
      if (kit.ctx) deck?.silence(kit.ctx.currentTime);
      tune = next;
      hot = null;
      beat = null;
      step = next ? resume[next] ?? 0 : 0;
      music.bpm = pace();
      if (next) music.start();
      else music.stop();
    },
    state(s) {
      // 一下子多出一大把＝換了一層，重新算吃掉幾成；同一層停一下再回來要接著緊張
      if (s.left > mood.left + 20) total = 0;
      total = Math.max(total, s.left);
      mood = { left: s.left, haggle: s.haggle, xray: s.xray };
      const player = ready();
      if (player) soak(player);
    },
    event(e) {
      const player = ready();
      if (!player) return;
      const t = kit.ctx!.currentTime;
      const { sfx } = player;
      switch (e.type) {
        case 'eat':
          if (gate('eat', 0.06, t)) sfx.eat(t, e.at, onBeat(t + 0.005));
          break;
        case 'coupon':
          player.duck(0.35, 0.35, t);
          sfx.coupon(t, e.at);
          break;
        case 'deal':
          player.duck(0.3, 0.25 + e.count * 0.12, t);
          sfx.deal(t, e.at, e.count);
          break;
        case 'caught':
          player.duck(0.12, 1.5, t);
          sfx.caught(t, e.at);
          break;
        case 'special':
          player.duck(0.5, 0.4, t);
          sfx.special(t, e.at, e.kind);
          break;
        case 'special-out':
          sfx.specialOut(t, e.at);
          break;
        case 'turn':
          // 殺價開始的掉頭跟折價券同時，不用再講一次
          if (e.to !== 'scared' && gate('turn', 0.3, t)) sfx.turn(t, e.to === 'work');
          break;
        case 'fooled':
          // 事件很密，只在看穿開著時偶爾出聲
          if (mood.xray && gate('fooled', 3, t)) sfx.fooled(t, e.at);
          break;
        case 'trick':
          player.duck(0.25, 1, t);
          sfx.trick(t);
          break;
        case 'hurry':
          sfx.hurry(t);
          break;
        case 'cleared':
          player.duck(0.1, 2, t);
          sfx.cleared(t);
          break;
      }
    },
    cue(name) {
      const player = ready();
      if (!player) return;
      const t = kit.ctx!.currentTime;
      if (!gate(name, 0.05, t)) return;
      const hush = { rewind: 1.2, over: 2.6, win: 1.6, lose: 1.7, 'lights-out': 0.7 }[name as string];
      if (hush) player.duck(name === 'lights-out' ? 0.4 : 0.1, hush, t);
      player.cue(name, t);
    },
    destroy() {
      music.stop();
      tune = null;
      if (kit.ctx) deck?.close(kit.ctx.currentTime);
      deck = null;
      beat = null;
    },
  };
}
