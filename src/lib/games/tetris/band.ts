/**
 * 聲音。一首自己寫的 D 小調進行曲，加上木塊、鐵鎚、銅管的音效。
 *
 * 音樂跟著那條溝走：平常低音號、小鼓、銅管都在；溝留好了，旋律抽掉，只剩小鼓越打越密；
 * 長條插下去，全員進來，高八度。旋律停在哪一句，就從下一句的開頭接，不倒回第一小節。
 */
import { hz, sound } from '@/lib/kit/sound';

type Note = readonly [step: number, pitch: string, length: number];

/** 一小節 16 格 */
export const BAR = 16;
/** 四小節一句 */
export const PHRASE = BAR * 4;

/** 旋律，一小節一行 */
export const MELODY: readonly (readonly Note[])[] = [
  [[0, 'D5', 6], [6, 'E5', 2], [8, 'F5', 4], [12, 'D5', 4]],
  [[0, 'A5', 8], [8, 'G5', 2], [10, 'F5', 2], [12, 'E5', 2], [14, 'D5', 2]],
  [[0, 'Bb5', 6], [6, 'A5', 2], [8, 'G5', 4], [12, 'Bb5', 4]],
  [[0, 'A5', 8], [8, 'E5', 4], [12, 'A4', 2], [14, 'C#5', 2]],
  [[0, 'D5', 6], [6, 'E5', 2], [8, 'F5', 4], [12, 'A5', 4]],
  [[0, 'D6', 8], [8, 'C6', 2], [10, 'Bb5', 2], [12, 'A5', 2], [14, 'G5', 2]],
  [[0, 'G5', 4], [4, 'Bb5', 4], [8, 'A5', 4], [12, 'C#5', 4]],
  [[0, 'D5', 8], [12, 'A4', 2], [14, 'C5', 2]],
  [[0, 'F5', 2], [2, 'F5', 2], [4, 'A5', 4], [8, 'F5', 2], [10, 'A5', 2], [12, 'C6', 4]],
  [[0, 'Bb5', 2], [2, 'A5', 2], [4, 'G5', 4], [8, 'E5', 2], [10, 'G5', 2], [12, 'C5', 4]],
  [[0, 'D5', 2], [2, 'D5', 2], [4, 'G5', 4], [8, 'Bb5', 2], [10, 'A5', 2], [12, 'G5', 4]],
  [[0, 'F5', 2], [2, 'E5', 2], [4, 'C#5', 4], [8, 'A4', 2], [10, 'C#5', 2], [12, 'E5', 2], [14, 'G5', 2]],
  [[0, 'D5', 6], [6, 'E5', 2], [8, 'F5', 4], [12, 'D5', 4]],
  [[0, 'G5', 6], [6, 'Bb5', 2], [8, 'G5', 4], [12, 'Eb5', 4]],
  [[0, 'E5', 4], [4, 'G5', 4], [8, 'C#5', 4], [12, 'E5', 4]],
  [[0, 'D5', 4], [4, 'A4', 4], [8, 'D5', 4], [12, 'A4', 2], [14, 'A4', 2]],
];

/** 每小節的低音（正拍、第三拍）與和弦（反拍的「恰」） */
export const HARMONY: readonly { bass: readonly [string, string]; chord: readonly string[] }[] = [
  { bass: ['D2', 'A2'], chord: ['F3', 'A3', 'D4'] },
  { bass: ['D2', 'A2'], chord: ['F3', 'A3', 'D4'] },
  { bass: ['G2', 'D2'], chord: ['G3', 'Bb3', 'D4'] },
  { bass: ['A2', 'E2'], chord: ['G3', 'A3', 'C#4'] },
  { bass: ['D2', 'A2'], chord: ['F3', 'A3', 'D4'] },
  { bass: ['Bb2', 'F2'], chord: ['F3', 'Bb3', 'D4'] },
  { bass: ['G2', 'A2'], chord: ['G3', 'Bb3', 'D4'] },
  { bass: ['D2', 'A2'], chord: ['F3', 'A3', 'D4'] },
  { bass: ['F2', 'C2'], chord: ['F3', 'A3', 'C4'] },
  { bass: ['C2', 'G2'], chord: ['G3', 'Bb3', 'C4'] },
  { bass: ['G2', 'D2'], chord: ['G3', 'Bb3', 'D4'] },
  { bass: ['A2', 'E2'], chord: ['G3', 'A3', 'C#4'] },
  { bass: ['D2', 'A2'], chord: ['F3', 'A3', 'D4'] },
  { bass: ['Eb2', 'Bb2'], chord: ['G3', 'Bb3', 'Eb4'] },
  { bass: ['A2', 'E2'], chord: ['G3', 'A3', 'C#4'] },
  { bass: ['D2', 'D2'], chord: ['F3', 'A3', 'D4'] },
];

/** plain：平常。hush：溝留好了在等。full：剛消四行，全員 */
export type Mood = 'plain' | 'hush' | 'full';

const brass = (pitch: string | number, at: number, seconds: number, gain: number, pan = 0, bright = 1500) =>
  sound.tone({
    type: 'sawtooth', freq: pitch, at, gain, pan, attack: 0.018, hold: Math.max(0.02, seconds - 0.05), release: 0.09,
    filter: { freq: bright, to: bright * 0.6, q: 0.8 }, id: `brass${pitch}${pan}`, gap: 5,
  });

const drum = (at: number, gain: number) =>
  sound.noise({ at, gain, release: 0.07, filter: { type: 'bandpass', freq: 2100, q: 0.7 }, id: 'snare', gap: 5 });

export function createBand() {
  let mood: Mood = 'plain';
  /** 0～1，長條越近越密 */
  let near = 0;
  let base = 0;
  /** 溝留好了、旋律抽掉的那一格。null：旋律還在走 */
  let cut: number | null = null;

  const music = sound.sequence({
    bpm: 104,
    play(raw, at) {
      if (mood === 'hush') cut ??= raw - base;
      else if (cut !== null) {
        // 從等待出來，旋律要從一句的開頭唱起，不要從半句接進去；也不要每次都倒回第一句。
        // 唱不到一小節就停的不算唱過：對戰一開局溝就是好的，第一根長條要接到第一句
        base = raw - Math.ceil(Math.max(0, cut - BAR) / PHRASE) * PHRASE;
        cut = null;
      }
      const step = raw - base;
      const bar = Math.floor(step / BAR) % MELODY.length;
      const s = step % BAR;
      const sixteenth = 60 / music.bpm / 4;
      const { bass, chord } = HARMONY[bar];

      if (mood === 'hush') {
        // 屬音踩著不放，小鼓從四分音符一路加到滾奏
        if (s % 8 === 0) brass('A1', at, sixteenth * 5, 0.2, 0, 420);
        const every = near > 0.8 ? 1 : near > 0.45 ? 2 : 4;
        if (s % every === 0) drum(at, (s % 4 === 0 ? 0.13 : 0.06) * (0.6 + near));
        return;
      }

      if (s === 0 || s === 8) brass(bass[s / 8], at, sixteenth * 3, 0.22, 0, 520);
      if (s === 4 || s === 12) chord.forEach((n, i) => brass(n, at, sixteenth * 1.3, 0.045, -0.35 + i * 0.12, 1100));
      const march = s === 0 ? 0.1 : s === 4 || s === 12 ? 0.15 : s === 14 || s === 15 || s === 7 ? 0.055 : 0;
      if (march) drum(at, march);

      for (const [when, pitch, length] of MELODY[bar]) {
        if (when !== s) continue;
        const long = sixteenth * length * 0.86;
        brass(pitch, at, long, 0.085, 0.12, 1900);
        if (mood === 'full') brass(hz(pitch) * 2, at, long, 0.035, 0.3, 3200);
        else brass(hz(pitch) * 1.003, at, long, 0.04, -0.12, 1500);
      }
      if (mood === 'full' && s % 8 === 0) sound.noise({ at, gain: 0.05, release: 0.35, filter: { type: 'highpass', freq: 5200 }, id: 'cymbal', gap: 5 });
    },
  });

  return {
    start() {
      base = 0;
      cut = null;
      music.start();
    },
    stop: () => music.stop(),
    get playing() {
      return music.playing;
    },
    /** 速度級數 1～20 */
    tempo(level: number) {
      music.bpm = 100 + Math.min(level, 12) * 5;
    },
    mood(next: Mood, closeness = 0) {
      near = closeness;
      mood = next;
    },
  };
}

/** 音效。side 決定左右聲道：你在左，機器在右、小聲一點 */
export const hit = {
  move: () => sound.tone({ type: 'triangle', freq: 620, to: 420, attack: 0.001, release: 0.028, gain: 0.1, id: 'move', gap: 18 }),
  rotate: () => {
    sound.tone({ type: 'triangle', freq: 760, to: 700, attack: 0.001, release: 0.045, gain: 0.13, id: 'rot' });
    sound.tone({ type: 'triangle', freq: 1140, to: 1050, attack: 0.001, release: 0.04, gain: 0.08, delay: 0.028, id: 'rot2' });
  },
  hold: () => sound.sweep(420, 840, 0.09, { type: 'triangle', gain: 0.12 }),
  land: () => sound.tone({ type: 'sine', freq: 180, to: 110, attack: 0.001, release: 0.06, gain: 0.16, id: 'land' }),
  drop(side: 'you' | 'machine') {
    const quiet = side === 'you' ? 1 : 0.32;
    const pan = side === 'you' ? -0.15 : 0.55;
    sound.tone({ freq: 150, to: 46, attack: 0.001, release: 0.14, gain: 0.5 * quiet, pan, id: `drop${side}` });
    sound.noise({ release: 0.045, gain: 0.34 * quiet, pan, filter: { type: 'bandpass', freq: 1500, to: 500, q: 0.8 }, id: `slap${side}` });
    sound.tone({ type: 'square', freq: 330, to: 210, attack: 0.001, release: 0.03, gain: 0.06 * quiet, pan, id: `tick${side}` });
  },
  clear(rows: number, side: 'you' | 'machine') {
    const quiet = side === 'you' ? 1 : 0.4;
    const pan = side === 'you' ? -0.1 : 0.5;
    sound.noise({ release: 0.16, gain: 0.14 * quiet, pan, filter: { type: 'highpass', freq: 2600 }, id: `rip${side}` });
    const run = ['D4', 'F4', 'A4', 'D5'].slice(0, rows + 1);
    run.forEach((p, i) =>
      sound.tone({ type: 'sawtooth', freq: p, delay: i * 0.055, attack: 0.01, hold: 0.05, release: 0.14, gain: 0.15 * quiet, pan, filter: { freq: 2200, to: 1000 }, id: `clr${side}${i}` }),
    );
  },
  four(side: 'you' | 'machine') {
    const quiet = side === 'you' ? 1 : 0.45;
    sound.tone({ freq: 92, to: 30, attack: 0.001, release: 0.7, gain: 0.8 * quiet, id: 'boom' });
    sound.noise({ release: 0.5, gain: 0.4 * quiet, filter: { freq: 5200, to: 180 }, id: 'crash' });
    sound.noise({ release: 1.4, gain: 0.12 * quiet, filter: { type: 'highpass', freq: 5600 }, id: 'cym' });
    // 你消的是大三和弦，它消的是小三和弦
    const chord = side === 'you' ? ['D3', 'A3', 'D4', 'F#4', 'A4', 'D5'] : ['D3', 'A3', 'D4', 'F4', 'Bb4'];
    chord.forEach((p, i) =>
      sound.tone({ type: 'sawtooth', freq: p, delay: 0.03 + i * 0.012, attack: 0.012, hold: 0.28, release: 0.5, gain: 0.13 * quiet, pan: (i - 2) * 0.15, filter: { freq: 3000, to: 700 }, id: `four${i}` }),
    );
  },
  /** 倒數：再等 n 塊 */
  count: (left: number) =>
    sound.tone({ freq: 130 * 2 ** ((5 - Math.min(left, 5)) / 12), to: 78, attack: 0.002, release: 0.34, gain: 0.42, id: 'timpani' }),
  /** 長條到手 */
  arrive() {
    ['A4', 'D5', 'A5'].forEach((p, i) =>
      sound.tone({ type: 'sawtooth', freq: p, delay: i * 0.07, attack: 0.012, hold: 0.06, release: 0.2, gain: 0.13, filter: { freq: 2600, to: 1400 }, id: `arr${i}` }),
    );
  },
  send: () => sound.noise({ attack: 0.12, release: 0.4, gain: 0.13, filter: { type: 'bandpass', freq: 500, to: 2600, q: 1.4 }, id: 'whoosh' }),
  garbage(rows: number, side: 'you' | 'machine') {
    const quiet = side === 'you' ? 1 : 0.5;
    for (let i = 0; i < Math.min(rows, 4); i++) {
      sound.tone({ type: 'square', freq: 74 - i * 5, to: 40, delay: i * 0.05, attack: 0.002, release: 0.16, gain: 0.2 * quiet, filter: { freq: 420 }, pan: side === 'you' ? -0.2 : 0.5, id: `slab${side}${i}` });
      sound.noise({ delay: i * 0.05, release: 0.08, gain: 0.2 * quiet, filter: { freq: 900, to: 200 }, id: `grit${side}${i}` });
    }
  },
  buried: () => sound.sweep(260, 120, 0.34, { type: 'triangle', gain: 0.2 }),
  creak: () => sound.tone({ type: 'sawtooth', freq: 190, to: 145, attack: 0.05, release: 0.3, gain: 0.05, pan: 0.6, filter: { type: 'bandpass', freq: 900, to: 500, q: 7 }, id: 'creak' }),
  win: () => ['D4', 'F#4', 'A4', 'D5', 'A4', 'D5', 'F#5'].forEach((p, i) => sound.tone({ type: 'sawtooth', freq: p, delay: 0.5 + i * 0.13, attack: 0.012, hold: i === 6 ? 0.5 : 0.08, release: 0.2, gain: 0.16, filter: { freq: 2800, to: 1200 }, id: `win${i}` })),
  lose: () => ['D4', 'C4', 'Bb3', 'A3', 'D3'].forEach((p, i) => sound.tone({ type: 'sawtooth', freq: p, delay: 0.5 + i * 0.2, attack: 0.02, hold: i === 4 ? 0.6 : 0.1, release: 0.2, gain: 0.15, filter: { freq: 1300, to: 600 }, id: `lose${i}` })),
};
