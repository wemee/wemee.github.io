/**
 * 無線電裡的聲音：沙沙的底噪、調諧時的嘯叫、隔著雜訊講話的人。
 *   const air = createAir();
 *   air.hiss(0.5, 1);                         // 雜訊大小 0～1、離頻道多近 0～1（近的時候有嘯叫滑過去）
 *   const talk = air.speak('ni3 hao3', { pitch: 120, onWord: (i) => … });
 *   talk.stop();
 * 人聲不是錄音也不是語音合成：每個字用母音的兩個共振峰加上國語的聲調，聽得出有人在講、聽不清楚講什麼。
 * 靜音或還沒解鎖時照樣走時間，字幕才不會停。
 */
import { sound, type Voice } from '@/lib/kit/sound';

/** 母音的第一、第二共振峰，Hz（成人的大約值） */
const VOWEL: Record<string, [number, number]> = { a: [820, 1280], o: [520, 900], e: [520, 1250], i: [300, 2250], u: [340, 760], v: [300, 1900] };
/** 聲調在 0～1 之間的音高倍率：陰平、陽平、上聲、去聲、輕聲 */
const TONE: Record<string, [number, number, number]> = { 1: [1.22, 1.22, 1.2], 2: [0.98, 1.08, 1.28], 3: [0.9, 0.78, 0.92], 4: [1.32, 1.1, 0.84], 0: [0.96, 0.92, 0.88] };
/** 開頭會噴氣的子音 */
const BREATHY = /^(zh|ch|sh|[zcsjqxhftkp])/;

export interface Word {
  /** 念的內容；逗號句號是停頓 */
  text: string;
  at: number;
  length: number;
}

/** 把讀音排成時間表，秒 */
export function timing(sounds: string, speed = 1): Word[] {
  let at = 0;
  return sounds.split(/\s+/).flatMap((text) => {
    if (text === ',' || text === '.') {
      at += (text === ',' ? 0.16 : 0.26) / speed;
      return [];
    }
    const length = (text.endsWith('0') ? 0.13 : 0.19) / speed;
    const word = { text, at, length };
    at += length + 0.02 / speed;
    return [word];
  });
}

export interface SpeakOptions {
  pitch?: number;
  speed?: number;
  gain?: number;
  onWord?(index: number): void;
  onEnd?(): void;
}

export function createAir() {
  let hiss: Voice | null = null;
  let whistle: Voice | null = null;
  let level = 0;

  const syllable = (ctx: AudioContext, out: AudioNode, w: Word, t: number, pitch: number) => {
    const tone = TONE[w.text.slice(-1)] ?? TONE[0];
    const body = w.text.slice(0, -1);
    const vowels = [...body].filter((c) => c in VOWEL);
    const [f1, f2] = VOWEL[vowels[0] ?? 'e'];
    const [g1, g2] = VOWEL[vowels[vowels.length - 1] ?? 'e'];
    const start = t + (BREATHY.test(body) ? 0.035 : 0);
    const end = t + w.length;
    const throat = ctx.createOscillator();
    throat.type = 'sawtooth';
    throat.frequency.setValueAtTime(pitch * tone[0], start);
    throat.frequency.linearRampToValueAtTime(pitch * tone[1], (start + end) / 2);
    throat.frequency.linearRampToValueAtTime(pitch * tone[2], end);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(1, start + 0.025);
    amp.gain.setValueAtTime(1, end - 0.05);
    amp.gain.linearRampToValueAtTime(0, end);
    for (const [from, to, q, loud] of [[f1, g1, 6, 1], [f2, g2, 9, 0.7]] as const) {
      const mouth = ctx.createBiquadFilter();
      mouth.type = 'bandpass';
      mouth.Q.value = q;
      mouth.frequency.setValueAtTime(from, start);
      mouth.frequency.linearRampToValueAtTime(to, end);
      const mix = ctx.createGain();
      mix.gain.value = loud;
      throat.connect(mouth).connect(mix).connect(amp);
    }
    amp.connect(out);
    throat.start(start);
    throat.stop(end + 0.01);
    if (BREATHY.test(body)) sound.noise({ at: t, attack: 0.004, release: 0.05, gain: 0.05, filter: { type: 'bandpass', freq: 2500, q: 1.2 }, id: 'breath' });
  };

  return {
    /** amount 底噪大小；near 離頻道多近，0～1 */
    hiss(amount: number, near = 0) {
      if (!hiss && amount > 0 && sound.ctx) {
        hiss = sound.noise({ hold: Infinity, attack: 0.05, gain: 0.001, filter: { type: 'bandpass', freq: 1700, q: 0.5 }, id: 'hiss' });
        whistle = sound.tone({ freq: 1200, hold: Infinity, attack: 0.05, gain: 0.0001, id: 'whistle' });
        level = 0;
      }
      if (!hiss || !whistle || (amount === 0 && level === 0)) return;
      level = amount;
      hiss.volume(amount * 0.17, 0.12);
      // 差拍：越靠近頻道音越低，對準時消失
      whistle.glide(180 + 1700 * (1 - near) ** 1.5, 0.04);
      whistle.volume(amount * 0.035 * Math.max(0, Math.sin(near * Math.PI)), 0.08);
    },

    speak(sounds: string, { pitch = 130, speed = 1, gain = 0.5, onWord, onEnd }: SpeakOptions = {}) {
      const words = timing(sounds, speed);
      const last = words[words.length - 1];
      const total = last ? last.at + last.length : 0;
      const timers = words.map((w, i) => setTimeout(() => onWord?.(i), w.at * 1000));
      timers.push(setTimeout(() => onEnd?.(), total * 1000 + 120));
      const { ctx, out } = sound;
      let master: GainNode | null = null;
      if (ctx && out && !sound.muted) {
        // 對講機的喇叭只有 400～2600 Hz，再加一點破音
        master = ctx.createGain();
        master.gain.value = gain;
        const high = ctx.createBiquadFilter();
        high.type = 'highpass';
        high.frequency.value = 420;
        const low = ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = 2600;
        const drive = ctx.createWaveShaper();
        drive.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 3.2) * 0.6);
        master.connect(high).connect(drive).connect(low).connect(out);
        const t0 = ctx.currentTime + 0.03;
        for (const w of words) syllable(ctx, master, w, t0 + w.at, pitch);
      }
      return {
        seconds: total,
        stop() {
          timers.forEach(clearTimeout);
          if (master && ctx) master.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        },
      };
    },

    /** 講完放開發話鍵的那一聲 */
    over() {
      sound.tone({ freq: 1180, type: 'square', release: 0.09, gain: 0.05, filter: { freq: 2400 } });
      sound.noise({ delay: 0.1, release: 0.14, gain: 0.1, filter: { type: 'bandpass', freq: 1800 } });
    },
    /** 訊息送達 */
    arrived() {
      sound.tone({ freq: 'A5', release: 0.12, gain: 0.16, type: 'triangle' });
      sound.tone({ freq: 'D6', release: 0.4, gain: 0.18, type: 'triangle', delay: 0.13 });
    },
    /** 訊息送不到 */
    lost() {
      sound.tone({ freq: 240, to: 170, release: 0.24, gain: 0.12, type: 'triangle' });
    },
  };
}

export type Air = ReturnType<typeof createAir>;
