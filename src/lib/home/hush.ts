/**
 * 首頁的聲音預設是關的（全站其他頁預設開）：一進門就出聲會嚇到人。
 * 沒按過全站靜音鈕的人在這一頁先當作靜音，不寫進設定；按下去才真的打開，之後每一頁都一致。
 */
import { sound } from '@/lib/kit/sound';
import { read } from '@/lib/kit/store';

export const audible = (): boolean => !sound.muted && read<unknown>('wemee:sound', null) !== null;

export function mountHushButton(button: HTMLButtonElement) {
  const sync = () => button.setAttribute('aria-pressed', String(audible()));
  button.addEventListener('click', () => {
    sound.muted = audible();
    sync();
    if (audible()) sound.click();
  });
  sound.onChange(sync);
  sync();
}
