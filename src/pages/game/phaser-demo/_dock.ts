/**
 * 拖價目表上的數字時，遊戲早就捲到看不見的地方了。這時把它搬到視窗的一角，拖的當下就看得到差別。
 * 只縮放、不重畫，所以搬過去是同一場遊戲，一格都不會斷。
 */
import type { Stage } from '@/lib/games/phaser/games/demo/view';

/** 遊戲在原地還露出這麼多，就不用搬 */
const ENOUGH = 0.35;

export function createDock(stage: HTMLElement, game: HTMLElement, measure: () => Stage | undefined) {
  const panel = stage.nextElementSibling as HTMLElement;
  const bill = document.querySelector<HTMLElement>('.bill')!;
  const close = stage.querySelector<HTMLButtonElement>('.undock')!;
  /** 正在調的那一列。它捲出畫面，小視窗就跟著收掉 */
  let row: HTMLElement | null = null;
  let width = innerWidth;

  /** 遊戲原本的位置現在露出幾成 */
  const inView = () => {
    const top = stage.parentElement!.getBoundingClientRect().top;
    const bottom = panel.getBoundingClientRect().top;
    return Math.max(0, Math.min(bottom, innerHeight) - Math.max(0, top)) / (bottom - top);
  };

  const undock = () => {
    if (!row) return;
    row = null;
    stage.classList.remove('docked');
    stage.removeAttribute('style');
    for (const name of ['width', 'height', 'right', 'bottom', 'transform']) game.style.removeProperty(name);
    close.hidden = true;
  };

  /** knob 是正在拖的那個數字 */
  const dock = (knob: HTMLElement) => {
    const s = measure();
    const li = knob.closest<HTMLElement>('li');
    if (!s || !li || inView() > ENOUGH) return;
    // 只留打得到的那一塊：人、箱子、杯子
    const px = 1 / s.dpr;
    const w = s.w * px, h = s.h * px, u = s.u * px;
    const left = s.wide ? s.hero.x * px - u * 1.25 : 0;
    const right = s.wide ? Math.min(w, s.jar.x * px + u * 1.5) : w;
    const top = Math.max(0, h - u * (s.wide ? 6.2 : 6.5));
    // 桌機放在收據那一欄，手機放在數字的對面
    const roomy = innerWidth > 1080;
    const column = bill.getBoundingClientRect();
    const k = Math.min(
      (roomy ? column.width + 44 : Math.min(innerWidth * 0.56, 340)) / (right - left),
      (innerHeight * (roomy ? 0.46 : 0.42)) / (h - top),
    );
    const at = knob.getBoundingClientRect();
    const below = roomy || at.top + at.height / 2 < innerHeight / 2;
    row = li;
    game.style.width = `${w}px`;
    game.style.height = `${h}px`;
    game.style.right = game.style.bottom = 'auto';
    game.style.transform = `scale(${k}) translate(${-left}px, ${-top}px)`;
    stage.style.width = `${(right - left) * k}px`;
    stage.style.height = `${(h - top) * k}px`;
    stage.style.left = `${roomy ? Math.max(12, column.left - 16) : 12}px`;
    stage.style.top = below ? 'auto' : '12px';
    stage.style.bottom = below ? '12px' : 'auto';
    stage.classList.add('docked');
    close.hidden = false;
  };

  close.addEventListener('click', undock);
  window.addEventListener('keydown', (event) => event.key === 'Escape' && undock());
  window.addEventListener('scroll', () => {
    if (!row) return;
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom < 40 || top > innerHeight - 40 || inView() > ENOUGH) undock();
  }, { passive: true });
  // 手機捲動時網址列會伸縮，那不算換尺寸
  window.addEventListener('resize', () => {
    if (innerWidth !== width) undock();
    width = innerWidth;
  });

  return { dock, undock };
}
