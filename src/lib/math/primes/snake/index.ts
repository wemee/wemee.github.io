/** 7393 那一頁的接線：第一間餵蛇，第二間密碼鎖 */
import { debug } from '@/lib/kit';
import { dial } from './dial';
import { feed } from './feed';

export function start(): void {
  const el = (id: string) => document.getElementById(id)!;
  // 畫布上的字要先叫字型來，不然第一次畫會用系統字
  void document.fonts.load('20px Huninn', '0123456789×=?左邊是每一層有幾條你走過塗掉格共，');
  const one = feed(el('feed')), two = dial(el('lock'));
  // 滑鼠和手指點過的按鈕不留焦點，不然捲下去讀文章時按空白鍵，會再按到它一次
  for (const id of ['feed', 'lock']) el(id).addEventListener('click', (e) => { if (e.detail) (document.activeElement as HTMLElement | null)?.blur(); }, true);
  addEventListener('keydown', (e) => {
    const num = /^(?:Digit|Numpad)([1-9])$/.exec(e.code), at = document.activeElement;
    if (!num || e.metaKey || e.ctrlKey || e.altKey || e.repeat || el('lock').contains(at) || at?.matches('input, textarea, select, [contenteditable]')) return;
    one.key(Number(num[1]));
  });
  debug({ loop: one.room.loop, feed: one, lock: two });
}
