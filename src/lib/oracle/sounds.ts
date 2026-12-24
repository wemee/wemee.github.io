/**
 * 石室裡的聲音，全部合成。乾的聲音走 kit 的 sound；迴音是自己接的捲積，
 * 脈衝響應用「越來越悶的雜訊」做出兩秒多的石頭房間。
 */
import { sound } from '@/lib/kit/sound';

interface Strike {
  /** 一組共振頻率（Hz）、各自的音量與衰減秒數 */
  modes: [number, number, number][];
  gain: number;
  pan?: number;
  delay?: number;
  /** 送多少進迴音 */
  wet?: number;
}

let room: { input: GainNode; ctx: AudioContext } | null = null;

function reverb(): GainNode | null {
  const { ctx, out } = sound;
  if (!ctx || !out) return null;
  if (room?.ctx === ctx) return room.input;
  const seconds = 2.6;
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, rate * seconds, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      // 高頻先被石頭吃掉：濾波係數隨時間變小
      const soft = 0.55 * Math.exp(-t * 1.9) + 0.03;
      low += ((Math.random() * 2 - 1) - low) * soft;
      data[i] = low * Math.exp(-t * 2.5);
    }
    // 早期反射：正面的牆與兩側
    for (const [at, level] of [[0.013, 0.5], [0.021, 0.42], [0.034, 0.3], [0.055, 0.22]]) data[Math.floor((at + ch * 0.004) * rate)] += level;
  }
  const convolver = ctx.createConvolver();
  convolver.buffer = buffer;
  const input = ctx.createGain();
  input.connect(convolver).connect(out);
  room = { input, ctx };
  return input;
}

const ready = () => sound.ctx?.state === 'running' && !sound.muted;

/** 敲一下有共振的東西（木頭、銅） */
function strike({ modes, gain, pan = 0, delay = 0, wet = 0.5 }: Strike) {
  const { ctx, out } = sound;
  const hall = reverb();
  if (!ready() || !ctx || !out || !hall) return;
  const t = ctx.currentTime + delay;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  const side = ctx.createStereoPanner();
  side.pan.value = Math.max(-1, Math.min(1, pan));
  const send = ctx.createGain();
  send.gain.value = wet;
  amp.connect(side);
  side.connect(out);
  side.connect(send).connect(hall);
  let longest = 0;
  for (const [freq, level, decay] of modes) {
    const osc = ctx.createOscillator();
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(level, t);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(env).connect(amp);
    osc.start(t);
    osc.stop(t + decay);
    longest = Math.max(longest, decay);
  }
  setTimeout(() => {
    side.disconnect();
    send.disconnect();
  }, (delay + longest + 0.1) * 1000);
}

/** 一段濾過的雜訊：砂、風、磨石 */
function hiss(o: { gain: number; seconds: number; from: number; to: number; type?: BiquadFilterType; q?: number; attack?: number; pan?: number; delay?: number; wet?: number }) {
  const { ctx, out } = sound;
  const hall = reverb();
  if (!ready() || !ctx || !out || !hall) return;
  const t = ctx.currentTime + (o.delay ?? 0);
  const length = Math.ceil(ctx.sampleRate * (o.seconds + 0.05));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = o.type ?? 'lowpass';
  filter.Q.value = o.q ?? 0.8;
  filter.frequency.setValueAtTime(o.from, t);
  filter.frequency.exponentialRampToValueAtTime(o.to, t + o.seconds);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(o.gain, t + (o.attack ?? 0.005));
  env.gain.exponentialRampToValueAtTime(0.0001, t + o.seconds);
  const side = ctx.createStereoPanner();
  side.pan.value = o.pan ?? 0;
  const send = ctx.createGain();
  send.gain.value = o.wet ?? 0.35;
  source.connect(filter).connect(env).connect(side);
  side.connect(out);
  side.connect(send).connect(hall);
  source.start(t);
  source.stop(t + o.seconds + 0.04);
  source.onended = () => {
    side.disconnect();
    send.disconnect();
  };
}

const vary = (amount: number) => 1 + (Math.random() - 0.5) * amount;

export const voices = {
  /** 木片碰石頭。flat：平面整個拍下去，比較悶、比較大聲 */
  clack(speed: number, flat: boolean, pan: number) {
    const hard = Math.min(speed / 5.5, 1);
    if (hard < 0.06) return;
    const f = (flat ? 610 : 830) * vary(0.14);
    strike({
      gain: 0.05 + 0.5 * hard ** 1.3,
      pan,
      wet: 0.3 + hard * 0.55,
      modes: [
        [f, 0.8, 0.075],
        [f * 1.83, 0.55, 0.05],
        [f * 2.71, 0.4, 0.038],
        [f * 4.1, 0.24, 0.022],
        [flat ? 150 : 210, flat ? 0.8 : 0.35, 0.07],
      ],
    });
    hiss({ gain: 0.22 * hard, seconds: 0.03, from: 5200, to: 1400, pan, wet: 0.4 });
  },
  /** 兩片在手心裡互碰 */
  rattle(amount: number) {
    strike({ gain: 0.06 + 0.12 * amount, wet: 0.25, modes: [[1150 * vary(0.2), 0.7, 0.035], [2050 * vary(0.2), 0.5, 0.025], [3300, 0.25, 0.015]] });
  },
  /** 鑿一個字：鐵碰石頭，再掉一點屑 */
  chisel(pan = 0) {
    const f = 2500 * vary(0.25);
    strike({ gain: 0.055, pan, wet: 0.4, modes: [[f, 0.7, 0.05], [f * 1.52, 0.5, 0.04], [f * 2.3, 0.3, 0.02], [390 * vary(0.2), 0.5, 0.03]] });
    hiss({ gain: 0.045, seconds: 0.16, from: 6000, to: 1800, type: 'bandpass', pan, delay: 0.02, wet: 0.2 });
  },
  /** 石頭臉在動：低低的磨石聲 */
  grind(amount: number) {
    hiss({ gain: 0.16 * amount, seconds: 0.5, attack: 0.12, from: 170, to: 95, q: 2.2, wet: 0.7 });
    hiss({ gain: 0.028 * amount, seconds: 0.42, attack: 0.1, from: 1500, to: 700, type: 'bandpass', q: 1.5, wet: 0.4 });
  },
  /** 磬：聖筊 */
  bell(gain = 0.2) {
    const f = 932;
    strike({ gain, wet: 0.8, modes: [[f, 0.7, 2.6], [f * 1.003, 0.4, 2.2], [f * 2.71, 0.34, 1.3], [f * 5.15, 0.18, 0.6], [f * 8.2, 0.1, 0.25]] });
  },
  /** 連三聖筊：一口大鐘 */
  gong() {
    const f = 104;
    strike({ gain: 0.5, wet: 1, modes: [[f, 0.9, 5.5], [f * 1.006, 0.6, 5], [f * 2.02, 0.5, 4], [f * 2.76, 0.42, 3.2], [f * 4.1, 0.25, 2], [f * 5.43, 0.2, 1.3], [f * 8.9, 0.1, 0.5]] });
    voices.bell(0.14);
  },
  /** 陰筊：遠遠一聲鼓 */
  drum() {
    sound.tone({ freq: 96, to: 48, glide: 0.22, release: 0.7, gain: 0.5 });
    hiss({ gain: 0.2, seconds: 0.3, from: 420, to: 110, wet: 0.9 });
  },
  /** 忍笑：喉嚨裡的石頭抖了幾下 */
  chuckle() {
    for (let i = 0; i < 5; i++) hiss({ gain: 0.13 - i * 0.015, seconds: 0.1, attack: 0.02, from: 330 - i * 22, to: 190, type: 'bandpass', q: 5, delay: i * 0.16 * vary(0.15), wet: 0.6 });
  },
  /** 想講話：很低、沒有內容的聲音 */
  mumble() {
    for (let i = 0; i < 5; i++) sound.tone({ freq: 72 * vary(0.25), type: 'sawtooth', attack: 0.05, hold: 0.06, release: 0.14, delay: i * 0.22, gain: 0.13, filter: { freq: 300 + Math.random() * 380, q: 4 }, id: `mumble${i}` });
  },
  /** 沙子從嘴裡流出來 */
  sand() {
    hiss({ gain: 0.1, seconds: 1.9, attack: 0.08, from: 5200, to: 2400, type: 'bandpass', q: 0.6, wet: 0.3 });
  },
  /** 印章蓋下去 */
  stamp() {
    sound.thud({ freq: 120, gain: 0.6, release: 0.24 });
    hiss({ gain: 0.12, seconds: 0.25, from: 900, to: 200, wet: 0.9 });
  },
  inhale() {
    hiss({ gain: 0.12, seconds: 0.95, attack: 0.8, from: 500, to: 1900, type: 'bandpass', q: 1.2, wet: 0.5 });
  },
  sneeze() {
    hiss({ gain: 0.7, seconds: 0.5, from: 3800, to: 260, wet: 1 });
    sound.tone({ freq: 190, to: 70, type: 'sawtooth', release: 0.3, gain: 0.3, filter: { freq: 900, to: 200 } });
  },
  /** 燈點著 */
  ignite() {
    hiss({ gain: 0.09, seconds: 0.5, attack: 0.05, from: 500, to: 1500, type: 'bandpass', wet: 0.4 });
  },
  snore() {
    hiss({ gain: 0.05, seconds: 1.5, attack: 0.7, from: 160, to: 230, q: 5, wet: 0.7 });
  },
  poke() {
    strike({ gain: 0.16, wet: 0.5, modes: [[240 * vary(0.1), 0.9, 0.06], [530, 0.4, 0.04], [1400, 0.2, 0.02]] });
  },
};
