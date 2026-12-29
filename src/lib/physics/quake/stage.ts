/** 四幕共用的台面：街、群組、畫面、聲音、按鈕。每一幕只管自己的規則。 */
import type { DragPoint } from '@/lib/kit/input';
import type { FittedCanvas } from '@/lib/kit/canvas';
import { sound } from '@/lib/kit/sound';
import type { Chat, Message } from './chat';
import type { Street } from './core';
import type { Act } from './layout';
import type { createView, Look } from './view';
import type { Which } from './waves';

export interface Stage {
  root: HTMLElement;
  $<T extends HTMLElement>(q: string): T;
  view: FittedCanvas;
  spots: ReturnType<typeof createView>['spots'];
  street: Street;
  chat: Chat;
  look: Look;
  /** 地底那一句話；空字串就收起來 */
  say(text: string): void;
  clock(time: string): void;
  post(m: Message): void;
  /** 群組往前走一步；搖著的時候照感覺說話，沒搖就把排好的台詞說完 */
  talk(shaking: boolean): Message | null;
  /** 牛翻身。done 在晃完、群組也講完之後才叫 */
  quake(which: Which, options?: { paper?: boolean; done?(): void }): void;
  /** 貓這一次有沒有被吵醒：0 睡得很好、1 半睡半醒、2 沒得睡、3 晃到一半被你抱去安靜的屋頂 */
  readonly cat: 0 | 1 | 2 | 3;
  /** 地底的大按鈕，null 收起來 */
  next(label: string | null, press?: () => void): void;
  /** 換你在群組裡回一句 */
  reply(texts: [string, string] | null, pick?: (n: 0 | 1) => void): void;
  /** 換幕 */
  go(act: Act): void;
  /** 這一趟走過哪幾幕 */
  readonly seen: ReadonlySet<Act>;
  /** 傳網址來的那家。told：第一幕已經提過他了 */
  readonly guest: { floors: number; floor: number; told: boolean } | null;
}

export interface Play {
  enter(): void;
  leave?(): void;
  update(dt: number): void;
  /** 每一格畫之前 */
  render?(): void;
  /** 回傳 true 才算抓到 */
  down?(p: DragPoint): boolean;
  move?(p: DragPoint): void;
  up?(p: DragPoint): void;
  /** 方向鍵與空白鍵；回傳有沒有用到 */
  key?(name: 'left' | 'right' | 'up' | 'down' | 'poke', down: boolean): void;
}

export const near = (p: { x: number; y: number }, q: { x: number; y: number }, r: number) => Math.hypot(p.x - q.x, p.y - q.y) < r;

export const noises = {
  /** 牛叫：s 越大越低 */
  moo(low: boolean) {
    const f = low ? 62 : 150, long = low ? 1.5 : 0.7;
    sound.tone({ freq: f * 0.85, to: f * 1.15, type: 'sawtooth', attack: 0.12, hold: long, release: 0.5, gain: 0.3, filter: { freq: low ? 420 : 900, to: low ? 260 : 600 } });
    sound.tone({ freq: f * 1.7, to: f * 2.2, type: 'triangle', attack: 0.15, hold: long * 0.8, release: 0.4, gain: 0.12 });
  },
  meow(angry = false) { sound.tone({ freq: angry ? 760 : 620, to: angry ? 420 : 880, type: 'triangle', attack: 0.04, hold: 0.09, release: 0.22, gain: 0.22 }); sound.tone({ freq: angry ? 1500 : 1240, to: angry ? 860 : 1700, type: 'sine', attack: 0.04, hold: 0.05, release: 0.16, gain: 0.08 }); },
  whoosh(long: number) { sound.noise({ attack: long * 0.4, hold: 0.1, release: long * 0.55, gain: 0.22, filter: { type: 'bandpass', freq: 300, to: 1400, q: 0.8 } }); },
  snore(out: boolean) { sound.noise({ attack: 0.35, hold: 0.25, release: 0.5, gain: out ? 0.1 : 0.16, filter: { type: 'lowpass', freq: out ? 420 : 210, to: out ? 160 : 320 } }); if (!out) sound.tone({ freq: 48, to: 58, type: 'sawtooth', attack: 0.25, hold: 0.3, release: 0.35, gain: 0.12, filter: { freq: 240, to: 200 } }); },
  honk() { for (const d of [0, 0.36]) { sound.tone({ freq: 880, type: 'square', attack: 0.004, hold: 0.1, release: 0.03, gain: 0.05, delay: d, pan: -0.3, id: `car${d}`, gap: 300 }); sound.tone({ freq: 660, type: 'square', attack: 0.004, hold: 0.1, release: 0.03, gain: 0.05, delay: d + 0.17, pan: -0.3, id: `cat${d}`, gap: 300 }); } },
  thud() { sound.thud({ freq: 70 }); },
  brick(floor: number) { sound.pluck(220 * 2 ** (floor / 14), { gain: 0.2 }); },
};
