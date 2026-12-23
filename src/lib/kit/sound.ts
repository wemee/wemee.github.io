/**
 * WebAudio 音效，全部即時合成。第一次使用者操作才會解鎖，在那之前呼叫都安靜地不做事。
 *   sound.tone({ freq: 'C5', to: 'C6', release: 0.2 });  sound.noise({ filter: { freq: 900 } });
 *   sound.pluck('E4');  sound.thud();  sound.click();  sound.sweep(200, 1200);  sound.chord(['C4', 'E4', 'G4']);
 *   const music = sound.sequence({ bpm: 110, play: (step, at) => sound.pluck(riff[step % 8], { at }) });
 *   mountMuteButton(button);
 * 音量與靜音全站共用（localStorage `wemee:sound`），改了會通知同頁其他地方與其他分頁。
 */
import { read, write } from './store';

const KEY = 'wemee:sound';
/** 同時發聲上限，再多耳朵也分不出來，只會破音 */
const MAX_VOICES = 32;
const SILENCE = 0.0001;

/** 頻率（Hz）或音名，例如 440、'A4'、'F#3'、'Bb2' */
export type Pitch = number | string;

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function hz(pitch: Pitch): number {
  if (typeof pitch === 'number') return pitch;
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(pitch);
  if (!match) throw new Error(`看不懂的音名：${pitch}`);
  const [, letter, accidental, octave] = match;
  const semitone = SEMITONES[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  return 440 * 2 ** ((semitone - 9) / 12 + Number(octave) - 4);
}

export interface Envelope {
  /** 最大音量 0～1 */
  gain?: number;
  /** 秒：淡入、維持、淡出。hold 給 Infinity 就一直響到 voice.stop() */
  attack?: number;
  hold?: number;
  release?: number;
}

export interface FilterOptions {
  /** 預設 lowpass */
  type?: BiquadFilterType;
  freq: number;
  /** 在聲音的長度內滑到這個頻率 */
  to?: number;
  q?: number;
}

export interface VoiceOptions extends Envelope {
  filter?: FilterOptions;
  /** -1 左 ～ 1 右 */
  pan?: number;
  /** 幾秒後響 */
  delay?: number;
  /** 指定 AudioContext 時間響，配 sequence 用 */
  at?: number;
  /** 限流：同一個 id 在 gap 毫秒內只響一次（預設 25）。一次打碎 20 塊磚時給同一個 id */
  id?: string;
  gap?: number;
}

export interface ToneOptions extends VoiceOptions {
  freq: Pitch;
  /** 滑到這個音高，花 glide 秒（預設滑完整個聲音） */
  to?: Pitch;
  glide?: number;
  type?: OscillatorType;
}

/** 正在響的聲音。沒解鎖或被限流時拿到的是空的，照樣可以呼叫 */
export interface Voice {
  stop(release?: number): void;
  /** 改音高（noise 是改濾波頻率） */
  glide(freq: Pitch, seconds?: number): void;
  volume(gain: number, seconds?: number): void;
}

const NO_VOICE: Voice = { stop() {}, glide() {}, volume() {} };

export interface SequenceOptions {
  bpm?: number;
  /** 一拍切幾格，預設 4（十六分音符） */
  stepsPerBeat?: number;
  /** 0～0.5，把偶數格往後拖 */
  swing?: number;
  /** step 從 0 一直往上數，自己取餘數；at 直接傳給音效的 at */
  play(step: number, at: number): void;
}

/** 在 param 上排一段音量包絡，回傳結束時間 */
export function envelope(param: AudioParam, t: number, env: Required<Envelope>): number {
  const { attack, hold, release } = env;
  const peak = Math.max(env.gain, SILENCE);
  param.setValueAtTime(SILENCE, t);
  param.linearRampToValueAtTime(peak, t + attack);
  if (hold === Infinity) return Infinity;
  param.setValueAtTime(peak, t + attack + hold);
  // 用指數淡出聽起來才自然，但指數不能到 0
  param.exponentialRampToValueAtTime(SILENCE, t + attack + hold + release);
  return t + attack + hold + release;
}

export function createSound() {
  type Settings = { muted: boolean; volume: number };
  const valid = (s: any) => typeof s?.muted === 'boolean' && s.volume >= 0 && s.volume <= 1;
  const load = () => read<Settings>(KEY, { muted: false, volume: 0.8 }, valid);

  let settings = load();
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let resuming = false;
  let voices = 0;
  let noiseBuffer: AudioBuffer | null = null;
  const strings = new Map<number, AudioBuffer>();
  const lastPlayed = new Map<string, number>();
  const listeners = new Set<() => void>();

  // ── 解鎖 ──

  const resume = async () => {
    if (!ctx || ctx.state === 'running' || document.hidden) return;
    resuming = true;
    await ctx.resume().catch(() => {});
    resuming = false;
  };
  const unlock = () => {
    // 手機的 pointerdown 還不算「使用者操作」，這時建立 AudioContext 會被擋還會噴警告，等 pointerup
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    if (!ctx && window.AudioContext) {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = loudness();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;
      // 壓縮器會自動補增益，32 個聲音疊在一起時還是會衝過頭，最後再收一點
      const trim = ctx.createGain();
      trim.gain.value = 0.85;
      out.connect(limiter).connect(trim).connect(ctx.destination);
    }
    resume();
  };
  if (typeof window !== 'undefined') {
    // 一直留著：iPhone 接完電話回來 context 會再被停掉，下一次觸碰要能救回來
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) {
      window.addEventListener(type, unlock, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) ctx?.suspend().catch(() => {});
      else resume();
    });
    window.addEventListener('storage', (event) => {
      if (event.key === KEY) apply(load());
    });
    window.addEventListener(KEY, (event) => {
      const detail = (event as CustomEvent).detail;
      if (valid(detail)) apply(detail);
    });
  }

  // ── 音量 ──

  /** 耳朵對音量是對數的，平方之後拉桿中間才聽起來像一半 */
  const loudness = () => (settings.muted ? 0 : settings.volume ** 2);
  const apply = (next: Settings) => {
    if (next.muted === settings.muted && next.volume === settings.volume) return;
    settings = next;
    if (ctx && out) out.gain.setTargetAtTime(loudness(), ctx.currentTime, 0.015);
    for (const listener of listeners) listener();
  };
  const change = (patch: Partial<Settings>) => {
    const next = { ...settings, ...patch };
    write(KEY, next);
    window.dispatchEvent(new CustomEvent(KEY, { detail: next }));
  };

  // ── 發聲 ──

  /** 現在能不能響、輪不輪得到它。回傳該響的時間，不能響回 null */
  const claim = (kind: string, o: VoiceOptions): number | null => {
    if (!ctx || (ctx.state !== 'running' && !resuming) || voices >= MAX_VOICES) return null;
    // 持續音例外：靜音時也要建立，取消靜音才聽得到
    if (settings.muted && o.hold !== Infinity) return null;
    const t = Math.max(o.at ?? 0, ctx.currentTime) + (o.delay ?? 0);
    const id = o.id ?? kind;
    const last = lastPlayed.get(id);
    if (last !== undefined && Math.abs(t - last) < (o.gap ?? 25) / 1000) return null;
    if (lastPlayed.size > 200) lastPlayed.clear();
    lastPlayed.set(id, t);
    return t;
  };

  /** 音源 → 濾波 → 包絡 → 左右 → 總音量 */
  const play = (
    source: OscillatorNode | AudioBufferSourceNode,
    t: number,
    o: VoiceOptions,
    env: Required<Envelope>,
    offset = 0,
  ): Voice => {
    const audio = ctx!;
    const amp = audio.createGain();
    const end = envelope(amp.gain, t, env);
    let tail: AudioNode = source;
    let filter: BiquadFilterNode | null = null;
    if (o.filter) {
      filter = audio.createBiquadFilter();
      filter.type = o.filter.type ?? 'lowpass';
      filter.Q.value = o.filter.q ?? 1;
      filter.frequency.setValueAtTime(o.filter.freq, t);
      if (o.filter.to && end < Infinity) filter.frequency.exponentialRampToValueAtTime(o.filter.to, end);
      tail = tail.connect(filter);
    }
    tail = tail.connect(amp);
    if (o.pan) {
      const panner = audio.createStereoPanner();
      panner.pan.value = o.pan;
      tail = tail.connect(panner);
    }
    tail.connect(out!);

    if ('buffer' in source) source.start(t, offset);
    else source.start(t);
    if (end < Infinity) source.stop(end + 0.02);
    voices++;
    source.onended = () => {
      voices--;
      tail.disconnect();
    };

    const pitch = 'frequency' in source ? source.frequency : filter?.frequency;
    return {
      stop(release = 0.1) {
        const now = audio.currentTime;
        if (now >= end) return;
        amp.gain.cancelScheduledValues(now);
        amp.gain.setTargetAtTime(0, now, release / 5);
        source.stop(now + release);
      },
      glide: (freq, seconds = 0.05) => {
        pitch?.setTargetAtTime(hz(freq), audio.currentTime, seconds / 3);
      },
      volume: (gain, seconds = 0.05) => {
        amp.gain.setTargetAtTime(gain, audio.currentTime, seconds / 3);
      },
    };
  };

  const playTone = (t: number, o: ToneOptions): Voice => {
    const { attack = 0.005, hold = 0, release = 0.2, gain = 0.3, type = 'sine' } = o;
    const osc = ctx!.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz(o.freq), t);
    if (o.to !== undefined) {
      const glide = o.glide ?? attack + (hold === Infinity ? 0 : hold) + release;
      osc.frequency.exponentialRampToValueAtTime(hz(o.to), t + glide);
    }
    return play(osc, t, o, { attack, hold, release, gain });
  };

  const playNoise = (t: number, o: VoiceOptions): Voice => {
    const audio = ctx!;
    if (!noiseBuffer) {
      noiseBuffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const source = audio.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const { attack = 0.003, hold = 0, release = 0.12, gain = 0.3 } = o;
    // 每次從不同的地方開始，連續的腳步聲才不會一模一樣
    return play(source, t, o, { attack, hold, release, gain }, Math.random() * 1.5);
  };

  /** Karplus-Strong 撥弦：一小段波形反覆平均，就會變成弦的聲音 */
  const stringBuffer = (period: number): AudioBuffer => {
    const cached = strings.get(period);
    if (cached) return cached;
    const audio = ctx!;
    const buffer = audio.createBuffer(1, audio.sampleRate * 1.5, audio.sampleRate);
    const data = buffer.getChannelData(0);
    // 起始波形是弦被撥開的三角形加一點雜訊。只用雜訊的話，每個音的音色會隨機亂跳
    let mean = 0;
    for (let i = 0; i <= period; i++) {
      const x = i / period;
      data[i] = (x < 0.2 ? x / 0.2 : (1 - x) / 0.8) + (Math.random() - 0.5) * 0.7;
      mean += data[i] / (period + 1);
    }
    // 直流成分衰減得最慢，不先扣掉，最後會只剩喇叭被推著不動
    for (let i = 0; i <= period; i++) data[i] = (data[i] - mean) * 1.4;
    for (let i = period + 1; i < data.length; i++) {
      data[i] = 0.498 * (data[i - period] + data[i - period - 1]);
    }
    strings.set(period, buffer);
    return buffer;
  };

  return {
    /** 要自己接線路（示波器、特殊合成）時用；解鎖前是 null。接到 out 才會吃到音量與靜音 */
    get ctx() {
      return ctx;
    },
    get out() {
      return out;
    },
    get muted() {
      return settings.muted;
    },
    set muted(muted: boolean) {
      change({ muted });
    },
    /** 0～1 */
    get volume() {
      return settings.volume;
    },
    set volume(volume: number) {
      change({ volume: Math.min(Math.max(volume, 0), 1) });
    },
    /** 音量或靜音改變時叫，不管是誰改的。回傳取消訂閱 */
    onChange(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** 單音，可滑音、可一直響（hold: Infinity） */
    tone(o: ToneOptions): Voice {
      const t = claim(`tone:${o.type}:${o.freq}`, o);
      return t === null ? NO_VOICE : playTone(t, o);
    },
    /** 白噪音，用 filter 捏成風、爆炸、沙沙聲 */
    noise(o: VoiceOptions = {}): Voice {
      const t = claim('noise', o);
      return t === null ? NO_VOICE : playNoise(t, o);
    },
    /** 撥弦，做旋律用 */
    pluck(freq: Pitch, o: VoiceOptions = {}): Voice {
      const t = claim(`pluck:${freq}`, o);
      if (t === null) return NO_VOICE;
      const { attack = 0.002, hold = 0, release = 1.2, gain = 0.4 } = o;
      const rate = ctx!.sampleRate;
      // 平均那一步會多延遲半個取樣；剩下的零頭用播放速度校準，高音才不會走音
      const period = Math.max(2, Math.round(rate / hz(freq) - 0.5));
      const source = ctx!.createBufferSource();
      source.buffer = stringBuffer(period);
      source.playbackRate.value = (hz(freq) * (period + 0.5)) / rate;
      return play(source, t, o, { attack, hold, release, gain });
    },
    /** 重物落地。freq 越低越重 */
    thud(o: VoiceOptions & { freq?: number } = {}): void {
      const t = claim('thud', o);
      if (t === null) return;
      const { freq = 140, gain = 0.6, release = 0.18, pan } = o;
      playTone(t, { freq, to: freq * 0.3, glide: release / 2, release, gain, pan });
      playNoise(t, { release: release * 0.6, gain: gain * 0.5, pan, filter: { freq: freq * 9, to: freq } });
    },
    /** 按鈕、卡榫的喀一聲 */
    click(o: VoiceOptions & { freq?: number } = {}): void {
      const t = claim('click', o);
      if (t === null) return;
      const { freq = 1800, gain = 0.2, pan } = o;
      playTone(t, { type: 'triangle', freq, to: freq * 0.5, attack: 0.001, release: 0.03, gain, pan });
    },
    /** 從一個音滑到另一個：跳躍、雷射、蓄力 */
    sweep(from: Pitch, to: Pitch, seconds = 0.25, o: Omit<ToneOptions, 'freq' | 'to'> = {}): Voice {
      const t = claim(`sweep:${from}:${to}`, o);
      return t === null ? NO_VOICE : playTone(t, { release: seconds, ...o, freq: from, to });
    },
    /** 同時幾個音；strum 是每個音錯開幾秒（琶音） */
    chord(
      pitches: Pitch[],
      { strum = 0, gain = 0.4, ...o }: Omit<ToneOptions, 'freq' | 'to'> & { strum?: number } = {},
    ): void {
      const t = claim(`chord:${pitches}`, o);
      if (t === null) return;
      // 音越多每個越小聲，總音量才差不多
      pitches.forEach((freq, i) =>
        playTone(t + i * strum, { release: 0.6, ...o, freq, gain: gain / Math.sqrt(pitches.length) }),
      );
    },

    /**
     * 背景音樂的節拍器。提早 0.15 秒把音排給音效卡，畫面卡頓也不會掉拍。
     * 可以在解鎖之前就 start，解鎖後從第 0 格開始。
     */
    sequence({ bpm = 100, stepsPerBeat = 4, swing = 0, play: playStep }: SequenceOptions) {
      let timer: ReturnType<typeof setInterval> | undefined;
      let step = 0;
      let next = 0;
      const tick = () => {
        if (ctx?.state !== 'running') return;
        const now = ctx.currentTime;
        // 剛開始，或主執行緒卡太久：從現在接著走，不要把漏掉的一次補完
        if (next < now) next = now + 0.05;
        while (next < now + 0.15) {
          const seconds = 60 / sequence.bpm / stepsPerBeat;
          playStep(step, next + (step % 2 ? swing * seconds : 0));
          next += seconds;
          step++;
        }
      };
      const sequence = {
        /** 隨時可改，下一格生效 */
        bpm,
        get playing() {
          return timer !== undefined;
        },
        /** 從頭開始 */
        start() {
          clearInterval(timer);
          step = 0;
          next = 0;
          timer = setInterval(tick, 25);
          tick();
        },
        stop() {
          clearInterval(timer);
          timer = undefined;
        },
      };
      return sequence;
    },
  };
}

export type Sound = ReturnType<typeof createSound>;

export const sound: Sound = createSound();

/**
 * 把一顆按鈕變成全站靜音鈕：點擊切換、aria-pressed 表示「已靜音」。
 * 長相看 [aria-pressed="true"] 自己畫；按鈕沒有文字也沒有 aria-label 時補上「靜音」。
 */
export function mountMuteButton(el: HTMLButtonElement, engine: Sound = sound): () => void {
  el.type = 'button';
  if (!el.textContent?.trim() && !el.hasAttribute('aria-label')) el.setAttribute('aria-label', '靜音');
  const sync = () => el.setAttribute('aria-pressed', String(engine.muted));
  const toggle = () => {
    engine.muted = !engine.muted;
    engine.click();
  };
  sync();
  el.addEventListener('click', toggle);
  const off = engine.onChange(sync);
  return () => {
    el.removeEventListener('click', toggle);
    off();
  };
}
