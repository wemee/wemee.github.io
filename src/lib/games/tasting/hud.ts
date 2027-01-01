/** 貼在畫面上的貼紙：省了多少、錢包、樓層、看穿、四招、旁白。只管長相，什麼時候出現由 game.ts 決定 */
import { createCounter, ease } from '@/lib/kit';
import { RULES } from './rules';
import type { ClerkId, TrickId } from './types';
import { HINT, purse, TRICKS, TRICK_NAME, WHY } from './words';

export function createHud(stage: HTMLElement) {
  const $ = <T extends HTMLElement>(name: string) => stage.querySelector<T>(`[data-${name}]`)!;
  const el = {
    score: $('score'), ran: $('ran'), floor: $('floor'), purse: $('purse'), ago: $('ago'), say: $('say'), face: $<HTMLImageElement>('face'), line: $('line'),
    see: $<HTMLButtonElement>('see'), tricks: $('tricks'), hint: $('hint'), what: $<HTMLButtonElement>('what'), duty: $<HTMLButtonElement>('duty'),
    fast: $<HTMLButtonElement>('fast'), quit: $<HTMLButtonElement>('quit'), skip: $('skip'), pause: $('pause'), sheet: $('sheet'), doors: $('doors'), deck: $('deck'), deckName: $('deck-name'), live: $('live'),
  };
  const points = createCounter((text) => (el.score.textContent = text));
  let bills = -1;
  /** 正在看哪一招的提示 */
  let asking: TrickId | null = null;
  let got: ReadonlySet<TrickId> = new Set();

  const hud = {
    el,
    /** 一口一元直接換，大筆的才跳 */
    score(n: number, jump = false): void {
      if (jump) points.to(n);
      else points.set(n);
    },
    /** 只給報讀軟體聽 */
    tell: (text: string) => (el.live.textContent = text),
    floor: (where: string, when: string) => (el.floor.innerHTML = `<b>${where}</b>${when}`),
    purse(n: number): void {
      if (n === bills) return;
      bills = n;
      el.purse.setAttribute('aria-label', purse(n));
      el.purse.innerHTML = Array.from({ length: RULES.bills }, (_, i) => `<i class="${i < n ? '' : 'gone'}"><b>100</b></i>`).join('');
    },
    /** 鈔票從錢包飛到店員手上；回傳一個照 0～1 擺位置的函式 */
    flyBill(to: { x: number; y: number }): (k: number) => void {
      const slots = el.purse.querySelectorAll('i:not(.gone)');
      const from = slots[slots.length - 1];
      if (!from) return () => {};
      const base = stage.getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const bill = from.cloneNode(true) as HTMLElement;
      bill.className = 'ta-bill';
      stage.append(bill);
      from.classList.add('gone');
      const x = a.left - base.left;
      const y = a.top - base.top;
      return (k) => {
        const t = ease.inOutCubic(k);
        bill.style.translate = `${x + (to.x - 22 - x) * t}px ${y + (to.y - y) * t - Math.sin(t * Math.PI) * 70}px`;
        bill.style.rotate = `${t * 380}deg`;
        bill.style.scale = `${1 + Math.sin(t * Math.PI) * 0.9 - t * 0.35}`;
        if (k >= 1) bill.remove();
      };
    },
    /** 旁白。who 有人就貼他的大頭照、用他的顏色 */
    say(text: string | null, who: ClerkId | null = null, face = ''): void {
      el.say.hidden = !text;
      if (!text) return;
      el.say.dataset.who = who ?? '';
      el.line.textContent = text;
      el.face.hidden = !face;
      if (face) el.face.src = face;
      hud.tell(text);
      // 每一句重新貼一次，看得出換句了
      el.say.style.animation = 'none';
      void el.say.offsetWidth;
      el.say.style.animation = '';
    },
    see(on: boolean): void {
      el.see.setAttribute('aria-pressed', String(on));
    },
    tricks(done: ReadonlySet<TrickId>, fresh?: TrickId): void {
      got = done;
      if (fresh) asking = null;
      for (const b of el.tricks.querySelectorAll<HTMLElement>('[data-trick]')) {
        const id = b.dataset.trick as TrickId;
        b.toggleAttribute('data-got', done.has(id));
        b.toggleAttribute('data-fresh', id === fresh);
      }
      hud.hint(asking);
    },
    /** 一次只提示一招：點到哪招看哪招，沒點就是下一招 */
    hint(id: TrickId | null): void {
      asking = id;
      const next = id ?? TRICKS.find((t) => !got.has(t));
      el.hint.textContent = next ? (got.has(next) ? WHY : HINT)[next] : '';
      for (const b of el.tricks.querySelectorAll<HTMLElement>('[data-trick]')) {
        const on = b.dataset.trick === next;
        b.toggleAttribute('data-next', on);
        b.setAttribute('aria-label', `${TRICK_NAME[b.dataset.trick as TrickId]}${got.has(b.dataset.trick as TrickId) ? ' 拿到了' : ''}`);
      }
    },
  };
  return hud;
}
export type Hud = ReturnType<typeof createHud>;
