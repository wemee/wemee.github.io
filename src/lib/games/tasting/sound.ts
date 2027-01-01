/** 聲音的介面。現在是空殼，真的由做聲音的人換上 */
import type { GameEvent, Scene } from './types';

export type CueName = 'start' | 'rewind' | 'lights-out' | 'lights-on' | 'caption' | 'bill' | 'door' | 'ding' | 'print' | 'stamp' | 'card' | 'over' | 'win' | 'lose';

export interface Sound {
  /** 換配樂；null 停 */
  scene(scene: Scene | 'duty' | null): void;
  event(e: GameEvent): void;
  /** 每秒幾次：緊張程度、殺價、看穿時悶住 */
  state(s: { left: number; haggle: number; xray: boolean }): void;
  cue(name: CueName): void;
  destroy(): void;
}

export const createSound = (): Sound => ({ scene() {}, event() {}, state() {}, cue() {}, destroy() {} });
