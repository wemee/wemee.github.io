/**
 * 聲音。主旋律寫在這裡，八小節剛好一杯；它的節奏就是箱子掉下來的節奏。
 * 所以只開「音效」的時候，打得準的那一聲「叮」其實已經在彈這首歌，只是還沒有伴奏。
 */
import { sound } from '@/lib/kit/sound';
import type { Clock } from './clock';
import { RULES, type Bar, type GameEvent, type JuiceCore } from './core';
import { feel } from './feel';

/** 每小節八格，. 是休息（休息時的叮用前一個音） */
const TUNE = [
  'A4 . C5 . E5 E5 E5 .',
  'D5 . C5 . B4 C5 A4 .',
  'D5 . F5 . A5 A5 A5 .',
  'G5 . F5 . E5 F5 D5 .',
  'E5 . G#5 . B5 B5 B5 .',
  'A5 . G#5 . F5 E5 D5 .',
  'C5 . E5 . A5 G#5 A5 .',
  'E5 . . . E5 E5 E5 .',
].map((bar) => bar.split(' '));

type Chord = { bass: [string, string, string]; keys: string[] };
const Am: Chord = { bass: ['A2', 'E2', 'A2'], keys: ['A3', 'C4', 'E4'] };
const Dm: Chord = { bass: ['D2', 'A2', 'D3'], keys: ['A3', 'D4', 'F4'] };
const E7: Chord = { bass: ['E2', 'B2', 'E3'], keys: ['G#3', 'D4', 'E4'] };
const CHORDS = [Am, Am, Dm, Dm, E7, E7, Am, Am];

/** 第 index 小節第 eighth 格該出什麼音 */
export function noteAt(index: number, eighth: number): string {
  const bar = TUNE[index % 8];
  for (let i = Math.min(7, Math.max(0, eighth)); i >= 0; i--) if (bar[i] !== '.') return bar[i];
  return bar[0];
}

export function createAudio() {
  /* ---- 一拳 ---- */
  const hit = (event: Extract<GameEvent, { type: 'hit' }>, bar: Bar | undefined, depth: number) => {
    const strong = event.grade === 'perfect';
    const heavy = event.box.big || event.box.gift;
    const power = strong ? 1 : 0.55;
    const eighth = bar ? Math.round(((event.box.big && !event.done ? event.at : event.box.arrive) - bar.start) / (bar.beat / 2)) : 0;
    const note = noteAt(bar?.index ?? 0, eighth);
    const crack = () => {
      sound.noise({ id: 'crack', release: 0.04, gain: 0.5 * power, filter: { type: 'highpass', freq: 2400 } });
      sound.click({ freq: 2600, gain: 0.22 * power });
    };
    const body = () => sound.thud({ freq: heavy ? 78 : 112, gain: 0.85 * power, release: heavy ? 0.26 : 0.17 });
    const squish = () => {
      sound.noise({ id: 'squish', delay: 0.02, attack: 0.012, release: 0.17, gain: 0.4 * power, filter: { type: 'bandpass', freq: 1900, to: 340, q: 3.5 } });
      sound.tone({ id: 'squish2', delay: 0.02, freq: 420, to: 130, release: 0.12, gain: 0.16 * power });
    };
    const bell = () => {
      if (!strong) return;
      sound.tone({ id: 'bell', freq: note, type: 'triangle', attack: 0.002, release: 0.42, gain: 0.26, delay: 0.004 });
      sound.tone({ id: 'bell2', freq: note.replace(/\d/, (n) => String(Number(n) + 1)), attack: 0.002, release: 0.2, gain: 0.1, delay: 0.004 });
    };
    feel.sound([crack, body, squish, bell], depth);
  };

  const play = (event: GameEvent, core: JuiceCore, depth: number) => {
    const bar = core.bars.findLast((b) => event.at >= b.start - 8);
    if (event.type === 'hit') hit(event, bar, depth);
    else if (event.type === 'swing') {
      if (!core.swingHit) sound.noise({ id: 'whiff', attack: 0.03, release: 0.12, gain: 0.16, filter: { type: 'bandpass', freq: 700, to: 2600, q: 1.5 } });
    } else if (event.type === 'land') {
      // 水位越高，瓶口剩的空氣越短，音就越高
      const pitch = 210 * (1 + Math.min(1.1, event.fill) * 1.5);
      sound.tone({ id: 'plop', freq: pitch, to: pitch * 1.9, attack: 0.006, release: 0.085, gain: 0.3, pan: 0.35 });
      sound.noise({ id: 'plop2', delay: 0.03, release: 0.1, gain: 0.07, pan: 0.35, filter: { type: 'bandpass', freq: 1800, to: 700, q: 2 } });
    } else if (event.type === 'miss') {
      sound.tone({ id: 'miss', freq: 190, to: 74, type: 'sawtooth', release: 0.26, gain: 0.16, filter: { freq: 620, to: 180 } });
    } else if (event.type === 'floor') {
      sound.noise({ id: 'splat', attack: 0.004, release: 0.2, gain: 0.3, filter: { freq: 1500, to: 160, q: 2 } });
      sound.thud({ freq: 70, gain: 0.35, release: 0.12 });
    } else if (event.type === 'cup') {
      // 果汁機轉起來，然後端出去
      sound.tone({ id: 'motor', freq: 96, to: 148, type: 'sawtooth', attack: 0.08, hold: 0.3, release: 0.3, gain: 0.1, pan: 0.35, filter: { freq: 700, to: 1500 } });
      sound.noise({ id: 'motor2', attack: 0.1, hold: 0.3, release: 0.3, gain: 0.07, pan: 0.35, filter: { type: 'bandpass', freq: 900, to: 1700, q: 1 } });
      const good = event.fill >= 0.8;
      sound.chord(good ? ['A4', 'C5', 'E5', 'A5'] : ['A3', 'C4', 'E4'], { delay: 0.5, strum: 0.06, type: 'triangle', gain: 0.4, release: 0.7 });
    }
  };

  /* ---- 配樂 ---- */
  /** 一格八分音符裡，第 layer 層要響什麼。順序就是疊上去的順序 */
  const step = (bar: Bar, i: number, at: number, layers: number) => {
    const rest = bar.index === RULES.bars;
    const chord = rest ? E7 : CHORDS[bar.index];
    const cha = i >= 4 && i <= 6;

    // 1 刮瓜、牛鈴、大鼓：慢、慢、恰恰恰
    if (i === 0 || i === 2) sound.noise({ id: 'guiro', at, attack: 0.05, hold: 0.05, release: 0.08, gain: 0.13, pan: -0.3, filter: { type: 'bandpass', freq: 2600, to: 4200, q: 3 } });
    if (cha) sound.noise({ id: 'guiro', at, attack: 0.004, release: 0.075, gain: 0.3, pan: -0.3, filter: { type: 'bandpass', freq: 3800, q: 2.4 } });
    if (i % 2 === 0) {
      sound.tone({ id: 'bellA', at, freq: 562, type: 'square', attack: 0.001, release: 0.07, gain: i % 4 ? 0.045 : 0.075, pan: 0.25, filter: { type: 'bandpass', freq: 1400, q: 1.2 } });
      sound.tone({ id: 'bellB', at, freq: 845, type: 'square', attack: 0.001, release: 0.06, gain: i % 4 ? 0.04 : 0.065, pan: 0.25, filter: { type: 'bandpass', freq: 1700, q: 1.2 } });
    }
    if (i === 0 || i === 3 || i === 6) sound.tone({ id: 'kick', at, freq: 120, to: 44, glide: 0.07, attack: 0.002, release: 0.16, gain: 0.5 });
    // 邦哥
    if (cha || i === 7) sound.tone({ id: 'bongo', at, freq: i === 7 ? 260 : 390, to: i === 7 ? 210 : 330, attack: 0.001, release: 0.1, gain: 0.2, pan: -0.15 });

    if (rest) {
      // 換杯子的那一小節：大家停下來，只留一句恰恰恰
      if (cha) sound.chord(['E3', 'G#3', 'D4', 'E4'], { at, type: 'sawtooth', attack: 0.006, release: 0.13, gain: 0.3, filter: { freq: 1900, to: 700 } });
      if (i >= 6) sound.tone({ id: `fill${i}`, at, freq: i === 6 ? 330 : 250, to: 180, release: 0.12, gain: 0.25, pan: 0.2 });
      return;
    }
    // 2 低音
    if (layers >= 2) {
      const n = i === 0 ? 0 : i === 3 ? 1 : i === 6 ? 2 : -1;
      if (n >= 0) {
        sound.tone({ id: 'bass', at, freq: chord.bass[n], type: 'triangle', attack: 0.008, hold: 0.1, release: 0.18, gain: 0.42 });
        sound.tone({ id: 'bass2', at, freq: chord.bass[n], type: 'sawtooth', attack: 0.006, hold: 0.05, release: 0.12, gain: 0.09, filter: { freq: 500, to: 180 } });
      }
    }
    // 3 電子琴，永遠踩在反拍
    if (layers >= 3 && (i === 1 || i === 3 || cha)) {
      sound.chord(chord.keys, { id: 'keys', at, type: 'square', attack: 0.004, release: cha ? 0.1 : 0.14, gain: 0.13, pan: -0.2, filter: { freq: 1500, to: 800 } });
    }
    // 4 主旋律，和箱子同一個節奏
    const note = TUNE[bar.index][i];
    if (layers >= 4 && note !== '.') {
      sound.tone({ id: 'lead', at, freq: note, type: 'sawtooth', attack: 0.014, hold: cha ? 0.05 : 0.16, release: 0.12, gain: 0.15, pan: 0.1, filter: { freq: 1300, to: 2600, q: 1.4 } });
      sound.tone({ id: 'lead2', at, freq: note, type: 'square', attack: 0.01, hold: cha ? 0.05 : 0.16, release: 0.1, gain: 0.045, pan: 0.1, filter: { freq: 2200 } });
    }
    // 5 拍手，加一個高八度
    if (layers >= 5) {
      if (cha) sound.noise({ id: 'clap', at, attack: 0.001, release: 0.09, gain: 0.26, filter: { type: 'bandpass', freq: 1500, q: 1.1 } });
      if (note !== '.') sound.tone({ id: 'high', at, freq: note.replace(/\d/, (n) => String(Number(n) + 1)), type: 'triangle', attack: 0.004, release: 0.2, gain: 0.09, pan: 0.3 });
    }
  };

  /** 已經排到哪一步了 */
  let queued = -1;
  /**
   * 把接下來 0.13 秒的音排給音效卡。用的是沒有頓格的時間（欠的還沒還），
   * 所以畫面停住的時候音樂照走，箱子再追上來。
   */
  const schedule = (core: JuiceCore, clock: Clock, layers: number) => {
    const ctx = sound.ctx;
    if (!ctx) return;
    const now = core.tick + clock.alpha + clock.debt * 60;
    if (queued < now - 8) queued = now - 1;
    for (const bar of core.bars) {
      if (bar.start > now + 9) break;
      for (let i = 0; i < 8; i++) {
        const when = bar.start + (i * bar.beat) / 2;
        if (when <= queued || when > now + 8 || when < now - 1) continue;
        step(bar, i, ctx.currentTime + Math.max(0, when - now) / 60, layers);
        queued = when;
      }
    }
  };

  return {
    play,
    schedule,
    /** 按下一顆鍵 */
    key: (on: boolean) => {
      sound.click({ freq: on ? 1500 : 900, gain: 0.25 });
      sound.tone({ id: 'key', freq: on ? 190 : 140, to: 70, release: 0.06, gain: 0.3 });
    },
    /** 拉總開關 */
    lever: (on: boolean) => {
      sound.thud({ freq: on ? 130 : 90, gain: 0.9, release: 0.12 });
      sound.click({ freq: 700, gain: 0.4 });
    },
    open: () => sound.chord(['E5', 'A5', 'C6', 'E6'], { strum: 0.045, type: 'triangle', gain: 0.35, release: 0.5, delay: 0.05 }),
  };
}
