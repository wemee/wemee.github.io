/** 頭上的對話泡泡。同時最多兩個，不出畫面、不疊在一起、不蓋到客人 */
import type { ClerkId, Frame, View } from './types';

export type Speaker = ClerkId | 'you';
interface Bubble { el: HTMLElement; who: Speaker; left: number; w: number; h: number }

const MOST = 2;
const EDGE = 6;

export class Talk {
  private bubbles: Bubble[] = [];
  /** 介面佔掉的上下高度，泡泡不進去 */
  inset = { top: 0, bottom: 0 };

  constructor(private readonly host: HTMLElement, private readonly view: View) {}

  say(who: Speaker, text: string, seconds = 1.1 + text.length * 0.11, puff = false): void {
    this.drop(this.bubbles.filter((b) => b.who === who));
    if (!puff && this.bubbles.length >= MOST) this.drop(this.bubbles.slice(0, 1));
    const el = document.createElement('p');
    el.className = puff ? 'ta-puff' : 'ta-talk';
    el.dataset.who = who;
    el.textContent = text;
    this.host.append(el);
    this.bubbles.push({ el, who, left: seconds, w: el.offsetWidth, h: el.offsetHeight });
  }

  get count(): number {
    return this.bubbles.length;
  }

  clear(): void {
    this.drop([...this.bubbles]);
  }

  private drop(list: Bubble[]): void {
    for (const b of list) b.el.remove();
    this.bubbles = this.bubbles.filter((b) => !list.includes(b));
  }

  update(now: Frame, dt: number): void {
    if (!this.bubbles.length) return;
    for (const b of this.bubbles) b.left -= dt;
    this.drop(this.bubbles.filter((b) => b.left <= 0));
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    const you = this.view.project(now.shopper.x, now.shopper.y, 0.9);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (const b of this.bubbles) {
      const at = b.who === 'you' ? now.shopper : now.clerks.find((c) => c.id === b.who);
      if (!at) continue;
      const head = this.view.project(at.x, at.y, 2.1);
      const foot = this.view.project(at.x, at.y, 0);
      const x = Math.min(width - b.w - EDGE, Math.max(EDGE, head.x - b.w / 2));
      const above = head.y - b.h - 12;
      const below = foot.y + 16;
      const clash = (y: number) => y < this.inset.top || y + b.h > height - this.inset.bottom
        || placed.some((p) => x < p.x + p.w && x + b.w > p.x && y < p.y + p.h + 4 && y + b.h + 4 > p.y)
        || (b.who !== 'you' && you.x > x - 14 && you.x < x + b.w + 14 && you.y > y - 24 && you.y < y + b.h + 24);
      // 上面放不下就放腳下；兩邊都不行就貼著上面，總比不見好
      const under = clash(above) && !clash(below);
      const y = under ? below : Math.max(this.inset.top, above);
      placed.push({ x, y, w: b.w, h: b.h });
      b.el.classList.toggle('under', under);
      b.el.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
      b.el.style.setProperty('--tail', `${Math.round(Math.min(b.w - 16, Math.max(16, head.x - x)))}px`);
    }
  }
}
