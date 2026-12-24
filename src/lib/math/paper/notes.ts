/**
 * 紙邊筆記與挑戰。HTML 由 Note.astro、Challenge.astro 產生，這裡負責「做到哪、出現到哪」。
 */
import { reducedMotion } from '@/lib/kit';
import { scratch, stampThud, tick } from './sounds';
import type { Pt } from './pen';
import { award, clearStampCache, drawStamp, hasStamp, stamps } from './stamps';

/* ------------------------------------------------ 筆記 */

const seen = new Set<string>();
const waiting = new Map<string, (() => void)[]>();

/** 讓 <Note id="…"> 用藍墨水寫出來。叫幾次都沒關係，只會寫一次 */
export function reveal(id: string): void {
  if (seen.has(id)) return;
  seen.add(id);
  for (const el of document.querySelectorAll<HTMLElement>(`[data-note="${id}"]`)) {
    el.classList.add('shown');
    el.querySelector('.note-hint')?.setAttribute('hidden', '');
  }
  scratch(0.8);
  waiting.get(id)?.forEach((fn) => fn());
  waiting.delete(id);
}

export const revealed = (id: string): boolean => seen.has(id);

/** 筆記出現的時候叫一次（例如第二則出現才開始第二段動畫）；已經出現就立刻叫 */
export function onReveal(id: string, fn: () => void): void {
  if (seen.has(id)) fn();
  else waiting.set(id, [...(waiting.get(id) ?? []), fn]);
}

/* ------------------------------------------------ 挑戰 */

export interface Quiz {
  readonly passed: boolean;
  /** 第 i 題（從 0 數）打紅勾，順便擦掉紅筆的話（已經打勾的再做到一次也會擦）；全部打勾就自動 pass()。false 是擦掉紅勾 */
  check(i: number, on?: boolean): void;
  /** 老師在旁邊用紅筆寫一句：「差一點，還差 0.3」。給空字串就擦掉。蓋了甲上之後不再寫字，直到 reset() */
  say(text: string): void;
  /** 蓋「甲上」，記進作業簿 */
  pass(): void;
  /** 再玩一次：擦掉紅勾、紅筆的話與印章（記錄不會消失） */
  reset(): void;
  /**
   * 剛蓋上去的大章移到這裡（中心，圖上的 px），地方小就用 scale 蓋小一點。
   * 哪裡空著要看當下的畫面才用這個；固定的位置在頁面寫 --stamp-bottom 這幾個 CSS 變數就好
   */
  stampAt(at: Pt, scale?: number): void;
  /** 只收圖上的大章，紅勾、得分欄、紀錄都留著。換題、重來時叫；不叫，手再碰到圖、或過幾秒它也會自己讓開 */
  lift(): void;
}

/** 大章在圖上留多久（ms）。過關的人會接著玩，章不能一直壓著數字和抓點 */
export const STAY = 2600;
/** 手馬上又碰到圖，也至少讓人看清楚這麼久 */
const SEEN = 700;

/** 頁面上那一塊 <Challenge>。一頁只有一題 */
export function quiz(): Quiz {
  const el = document.querySelector<HTMLElement>('[data-quiz]');
  if (!el) throw new Error('這一頁沒有 <Challenge>');
  const id = el.dataset.quiz!;
  const goals = [...el.querySelectorAll<HTMLElement>('[data-goal]')];
  const note = el.querySelector<HTMLElement>('.quiz-say')!;
  let passed = false;
  // 章蓋在題目那張紙的圖上，不是第一張
  const stage = (el.closest('[data-sheet]') ?? document).querySelector<HTMLElement>('[data-stage]') ?? document.querySelector<HTMLElement>('[data-stage]');

  const api: Quiz = {
    get passed() {
      return passed;
    },
    check(i, on = true) {
      const goal = goals[i];
      if (!goal) return;
      // 做到了，上一次的「還沒，再推」就過期了
      if (on) api.say('');
      if (goal.classList.contains('done') === on) return;
      goal.classList.toggle('done', on);
      goal.querySelector('.sr')!.textContent = on ? '（做到了）' : '';
      if (!on) return;
      if (goals.every((g) => g.classList.contains('done'))) api.pass();
      else tick();
    },
    say(text) {
      // 每一課都是「沒做到就 say」，過關後繼續玩也會叫到；章都蓋了就別再挑剔
      if (passed) text = '';
      if (note.textContent !== text) note.textContent = text;
    },
    pass() {
      if (passed) return;
      passed = true;
      award(id);
      el.classList.add('passed');
      api.say('');
      thump(id, stage);
    },
    reset() {
      passed = false;
      api.say('');
      el.classList.remove('passed');
      goals.forEach((g, i) => api.check(i, false));
      document.querySelectorAll('.stage-stamp').forEach((s) => s.remove());
    },
    stampAt([x, y], scale = 1) {
      const stamp = stage?.querySelector<HTMLElement>('.stage-stamp:not(.away)');
      if (stamp) Object.assign(stamp.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto', translate: '-50% -50%', scale: `${scale}` });
    },
    lift,
  };
  return api;
}

let leave = 0;
let hands: AbortController | undefined;

function lift(): void {
  clearTimeout(leave);
  hands?.abort();
  for (const stamp of document.querySelectorAll<HTMLElement>('.stage-stamp:not(.away)')) {
    // 淡掉的那一下寫在 math.css
    stamp.classList.add('away');
    if (reducedMotion()) stamp.remove();
    else setTimeout(() => stamp.remove(), 260);
  }
}

/** 章蓋在圖上（眼睛在那裡），得分欄也留一顆小的 */
function thump(id: string, stage: HTMLElement | null): void {
  if (stage) {
    const canvas = stampCanvas(id, 84);
    // 多大、蓋在哪都由 math.css 的 .stage-stamp 決定
    canvas.removeAttribute('style');
    canvas.classList.add('stage-stamp');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', '老師蓋了甲上');
    stage.append(canvas);
    clearTimeout(leave);
    hands?.abort();
    hands = new AbortController();
    leave = window.setTimeout(lift, STAY);
    const born = performance.now();
    for (const type of ['pointerdown', 'keydown'] as const) stage.addEventListener(type, (e) => {
      // 方向鍵按著不放，還是剛剛那一下
      if ('repeat' in e && e.repeat) return;
      clearTimeout(leave);
      leave = window.setTimeout(lift, Math.max(SEEN - (performance.now() - born), 0));
    }, { capture: true, signal: hands.signal });
  }
  if (reducedMotion()) {
    stampThud();
    return showScore(id);
  }
  // 章落到紙上的那一格才出聲、才震，和 .stage-stamp 的動畫時間一致
  setTimeout(() => {
    stampThud();
    stage?.animate(
      [{ translate: '0 0' }, { translate: '0 5px' }, { translate: '-3px -2px' }, { translate: '2px 1px' }, { translate: '0 0' }],
      { duration: 220 },
    );
    showScore(id);
  }, 190);
}

export function stampCanvas(id: string, r: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const size = Math.ceil(r * 2.4);
  canvas.width = canvas.height = size * 2;
  canvas.style.width = canvas.style.height = `${size}px`;
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);
  drawStamp(g, size / 2, size / 2, r, { day: stamps()[id], seed: id.length });
  return canvas;
}

/** 有章的 [data-stamp-for="作品 id"] 都蓋上。目錄、封面、課程頁的得分欄共用 */
export function showScore(only?: string): void {
  for (const box of document.querySelectorAll<HTMLElement>('[data-stamp-for]')) {
    const id = box.dataset.stampFor!;
    if (only && id !== only) continue;
    if (!hasStamp(id)) continue;
    const r = Number(box.dataset.r ?? 26);
    box.classList.add('stamped');
    box.replaceChildren(stampCanvas(id, r));
    const label = document.createElement('span');
    label.className = 'sr';
    label.textContent = '甲上';
    box.append(label);
  }
}

/** MathLayout 與目錄頁開場叫一次 */
export function setupPage(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-note]')) {
    // 不想玩、只想看的人：點提示就直接寫出來
    el.querySelector('.note-hint')?.addEventListener('click', () => reveal(el.dataset.note!));
  }
  showScore();
  // 章上的字要等圓體載好；先用系統字蓋，載好再蓋一次
  document.fonts?.load('20px Huninn', '甲上挫屎勇閱數學0123456789.').then(() => {
    clearStampCache();
    showScore();
  }, () => {});
}
