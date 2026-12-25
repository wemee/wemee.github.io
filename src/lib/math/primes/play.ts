/**
 * 路上的玩法。路只有一條，換的是玩法：走路、開關、對摺、尺、上色、跳法、捲。
 * 每種玩法一個資料夾，交出一個 make(stage, panel)；切換、畫布、迴圈、輸入由 road.ts 管。
 */
import type { G, Scene } from './night';

export type PlayId = 'walk' | 'switches' | 'fold' | 'ruler' | 'color' | 'jump' | 'coil';

export interface PlayInfo {
  id: PlayId;
  /** 下面那排按鈕上的字 */
  label: string;
  /** 標題底下那一句，講你會做什麼、要找什麼。可以換行 */
  ask: string;
}

export const PLAYS: PlayInfo[] = [
  { id: 'walk', label: '走路', ask: '一步是一個數。踩到質數，燈就亮。' },
  { id: 'switches', label: '開關', ask: '一百個人輪流去碰開關。' },
  { id: 'fold', label: '對摺', ask: '把路摺回來，上下相加都一樣。' },
  { id: 'ruler', label: '尺', ask: '尺的兩頭都踩到燈，就得一分。\n多長的尺，分數最高？' },
  { id: 'color', label: '上色', ask: '燈分成兩隊賽跑。你押哪一隊？' },
  { id: 'jump', label: '跳法', ask: '每次多跳兩步，盞盞都亮。\n能一直亮下去嗎？' },
  { id: 'coil', label: '捲', ask: '把路捲起來，燈會排成什麼？' },
];

/** 手指或滑鼠，座標是畫布的 CSS px */
export interface Touch {
  x: number;
  y: number;
  /** 離上一次的位移 */
  dx: number;
  dy: number;
  startX: number;
  startY: number;
  /** 毫秒 */
  time: number;
}

export interface Stage {
  readonly g: G;
  /** 畫布改大小就換一份新的，不要存起來用 */
  readonly scene: Scene;
  /** 這一頁跑了幾秒，捲出畫面時會停 */
  readonly now: number;
  /** 訪客碰過這一頁了沒。還沒碰就自己先演 */
  readonly touched: boolean;
  /** 使用者開了「減少動態效果」：不要自己演，動畫直接跳到結果 */
  readonly calm: boolean;
  /** 換掉標題下那一句，給 null 就換回 PLAYS 裡原本的 */
  ask(text: string | null): void;
}

export interface Play {
  /** 換到這種玩法時叫；之前玩到一半的要接得回來 */
  enter?(): void;
  leave?(): void;
  /** dt 永遠是 1/60 秒 */
  update(dt: number): void;
  /** 整張畫布都歸你畫。alpha 是上一步到這一步走到哪（0～1），會動的位置用它插值 */
  draw(alpha: number): void;
  resize?(): void;
  /** 回 false 表示沒抓到東西 */
  down?(p: Touch): boolean | void;
  move?(p: Touch): void;
  /** tap：手指幾乎沒動就放開 */
  up?(p: Touch, tap: boolean): void;
  /** 被系統打斷（例如手機改成捲頁） */
  cancel?(): void;
  /** 回 true 表示這個鍵我用掉了。code 是 KeyboardEvent.code；上下鍵留給捲頁 */
  key?(code: string, down: boolean): boolean | void;
  /** 觸控板左右滑，px */
  wheel?(dx: number): void;
  /** 網址帶 ?debug 時掛在 window.__work.play，驗收用來跳到指定狀態 */
  debug?: Record<string, unknown>;
}

/** panel 是這種玩法自己的 DOM（components/math/primes/<名字>.astro） */
export type MakePlay = (stage: Stage, panel: HTMLElement) => Play;
