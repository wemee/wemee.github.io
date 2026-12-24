/**
 * 機台的聲音。分兩種：
 *   機械聲（釘子、軌道、進洞）永遠清楚；
 *   演出的聲音（配樂、鼓、喊話）在看穿之後會變悶，像隔著一道牆在聽。
 */
import { sound } from '@/lib/kit';
import type { ToneOptions, VoiceOptions } from '@/lib/kit/sound';

let muffled = false;

const show = <T extends VoiceOptions>(o: T): T =>
  muffled ? { ...o, gain: (o.gain ?? 0.3) * 0.8, filter: { type: 'lowpass', freq: 420, q: 0.7 } } : o;
const tone = (o: ToneOptions) => sound.tone(show(o));
const pan = (x: number) => Math.max(-0.7, Math.min(0.7, (x - 220) / 260));

const THEME = ['C5', 'D5', 'E5', 'G5', 'A5', 'G5', 'E5', 'D5', 'E5', 'G5', 'A5', 'C6', 'A5', 'G5', 'E5', 'G5'];
const BASS = ['C3', 'C3', 'G2', 'G2', 'A2', 'A2', 'G2', 'G2'];

const party = sound.sequence({
  bpm: 152,
  stepsPerBeat: 2,
  play(step, at) {
    const k = step % 16;
    tone({ freq: THEME[(k + (step % 64 >= 32 ? 5 : 0)) % 16], type: 'square', release: 0.13, gain: 0.1, at, id: 'lead' });
    if (k % 2 === 0) tone({ freq: BASS[(k / 2) % 8], type: 'triangle', release: 0.18, gain: 0.2, at, id: 'bass' });
    sound.noise(show({ release: k % 4 === 2 ? 0.09 : 0.03, gain: k % 4 === 2 ? 0.09 : 0.04, at, id: 'hat', filter: { type: 'highpass', freq: 6000 } }));
  },
});

const chase = sound.sequence({
  bpm: 168,
  stepsPerBeat: 2,
  play(step, at) {
    const bar = Math.floor(step / 8);
    const root = 45 + Math.min(bar, 7);
    const midi = root + [0, 0, 12, 0, 7, 0, 12, 10][step % 8];
    tone({ freq: 440 * 2 ** ((midi - 69) / 12), type: 'sawtooth', release: 0.1, gain: 0.1 + Math.min(bar, 6) * 0.01, at, id: 'chase', ...(muffled ? {} : { filter: { type: 'lowpass', freq: 900 + bar * 260 } }) });
    if (step % 2 === 0) sound.thud(show({ freq: 90, gain: 0.22, release: 0.1, at, id: 'kick' }));
  },
});

let music: 'none' | 'chase' | 'party' = 'none';

export const sfx = {
  muffle(on: boolean) {
    muffled = on;
  },
  music(next: typeof music) {
    if (next === music) return;
    music = next;
    party.stop();
    chase.stop();
    if (next === 'party') party.start();
    if (next === 'chase') chase.start();
  },
  pin(x: number, speed: number) {
    const v = Math.min(speed / 500, 1);
    sound.tone({ freq: 2600 + Math.random() * 2600, to: 2400, type: 'triangle', attack: 0.001, release: 0.035 + v * 0.03, gain: 0.018 + v * 0.05, pan: pan(x), id: 'pin', gap: 18 });
  },
  wall(x: number) {
    sound.click({ freq: 900, gain: 0.03, pan: pan(x), id: 'wall', gap: 40 });
  },
  fire() {
    sound.noise({ release: 0.09, gain: 0.05, pan: -0.6, id: 'fire', filter: { type: 'bandpass', freq: 700, to: 2600, q: 2 } });
    sound.click({ freq: 300, gain: 0.07, pan: -0.6, id: 'fire2' });
  },
  back() {
    sound.sweep(500, 180, 0.2, { type: 'triangle', gain: 0.08, pan: -0.6 });
  },
  pocket() {
    sound.thud({ freq: 210, gain: 0.32, release: 0.1, id: 'pocket' });
    sound.tone({ freq: 'E6', to: 'B6', glide: 0.05, type: 'square', release: 0.16, gain: 0.07, delay: 0.03 });
  },
  pay(n: number) {
    for (let i = 0; i < Math.min(n, 5); i++) {
      sound.tone({ freq: 3000 + Math.random() * 1800, type: 'triangle', attack: 0.001, release: 0.05, gain: 0.045, delay: i * 0.028, pan: 0.2, id: `pay${i}`, gap: 60 });
    }
  },
  stop(i: number) {
    tone({ freq: [392, 494, 440][i] ?? 440, type: 'square', attack: 0.001, release: 0.08, gain: 0.08, id: 'stop' });
    sound.thud(show({ freq: 120, gain: 0.16, release: 0.07, id: 'stopthud' }));
  },
  reach() {
    ['G4', 'C5', 'E5', 'G5'].forEach((freq, i) => tone({ freq, type: 'square', release: 0.16, gain: 0.09, delay: i * 0.07, id: `reach${i}` }));
  },
  drum() {
    sound.thud(show({ freq: 74, gain: 0.55, release: 0.28, id: 'drum' }));
  },
  stick() {
    for (let i = 0; i < 9; i++) sound.click(show({ freq: 1300, gain: 0.09, delay: i * 0.13, id: `stick${i}` }));
  },
  lose() {
    ['E4', 'Eb4', 'D4', 'C#4'].forEach((freq, i) => tone({ freq, type: 'triangle', release: i === 3 ? 0.5 : 0.16, gain: 0.2, delay: i * 0.15, id: `lose${i}` }));
  },
  win() {
    ['C5', 'E5', 'G5', 'C6', 'E6', 'G6'].forEach((freq, i) => tone({ freq, type: 'square', release: 0.3, gain: 0.1, delay: i * 0.075, id: `win${i}` }));
    sound.noise(show({ release: 0.9, gain: 0.12, delay: 0.42, filter: { type: 'highpass', freq: 5000 }, id: 'cymbal' }));
  },
  dark() {
    sfx.music('none');
    sound.sweep(300, 40, 0.8, show({ type: 'sawtooth' as const, gain: 0.1 }));
  },
  v() {
    ['C6', 'G6', 'C7'].forEach((freq, i) => sound.tone({ freq, type: 'square', release: 0.2, gain: 0.09, delay: i * 0.06, id: `v${i}` }));
  },
  gate() {
    sound.click({ freq: 520, gain: 0.14 });
  },
  coin() {
    [0, 0.09, 0.16, 0.21].forEach((delay, i) => sound.tone({ freq: 4200 - i * 180, type: 'triangle', attack: 0.001, release: 0.12, gain: 0.12 / (i + 1), delay, id: `coin${i}` }));
  },
  bill() {
    sound.noise({ hold: 0.3, release: 0.12, gain: 0.1, filter: { type: 'bandpass', freq: 1400, q: 1.4 } });
    sfx.pay(5);
  },
  /** 壓克力變透明：外面的聲音被關到門外 */
  peel(on: boolean) {
    sound.sweep(on ? 1400 : 180, on ? 90 : 900, 0.4, { type: 'sine', gain: 0.22 });
    sound.click({ freq: 240, gain: 0.25 });
  },
  stamp() {
    sound.thud({ freq: 130, gain: 0.4, release: 0.09, id: 'stamp' });
  },
  whirr(seconds: number) {
    const voice = sound.noise({ hold: seconds, release: 0.2, gain: 0.07, filter: { type: 'bandpass', freq: 900, to: 3200, q: 3 } });
    return voice;
  },
  printer() {
    sound.noise({ release: 0.05, gain: 0.05, id: 'printer', gap: 60, filter: { type: 'bandpass', freq: 2100, q: 4 } });
  },
};
