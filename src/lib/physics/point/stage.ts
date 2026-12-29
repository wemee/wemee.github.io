/** 五幕共用的舞台：一張畫布、標題、下面那塊字和按鈕。每一幕自己管自己的畫面和手勢。 */
import type { FittedCanvas } from '@/lib/kit';
import type { Spot, Way } from './core';
import type { XY } from './figure';
import type { Scene } from './scene';

export const VERBS = ['point', 'jump', 'dig', 'turn', 'floor'] as const;
export type Verb = (typeof VERBS)[number];

export interface Btn { id: string; text: string; run(): void; ghost?: boolean; off?: boolean }
export interface Words { big?: string; say?: string; fact?: string; acts?: Btn[] }

export interface Stage {
  fit: FittedCanvas;
  scene: Scene;
  calm: boolean;
  touch: boolean;
  home: Spot;
  /** 從家裡到紐約 */
  way: Way;
  /** 第一幕指了往下幾度 */
  mine: number | null;
  /** 拿到動作感測的權限了 */
  phone: boolean;
  /** 現在，毫秒。除錯時可以改 */
  now(): number;
  title(text: string): void;
  words(w: Words): void;
  /** 只換一句話，不動按鈕 */
  tell(w: Omit<Words, 'acts'>): void;
  /** 說明放右邊（寬螢幕）；底是深色時標題變白；說明底下是淺色就用深色的字 */
  look(o: { side?: boolean; night?: boolean; pale?: boolean }): void;
  /** 標題底下到說明上面，畫面可以用的範圍 */
  room(): { top: number; bottom: number };
  go(verb: Verb): void;
  shareButton(text: () => string, label?: string): Btn;
}
export interface Act {
  enter(from: Verb | null): void;
  leave?(): void;
  update(dt: number): void;
  draw(): void;
  resize?(): void;
  down?(p: XY, e: PointerEvent): void;
  /** held：手指（或滑鼠鍵）按著 */
  move?(p: XY, e: PointerEvent, held: boolean): void;
  up?(p: XY, e: PointerEvent): void;
  key?(key: string): boolean;
}
