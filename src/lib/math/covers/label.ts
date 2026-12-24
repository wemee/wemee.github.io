/**
 * 封面上那張姓名條。寫了就存在這台電腦的瀏覽器（localStorage `wemee:math:cover`），
 * 四本作業簿共用：在一本上寫了名字，其他本也有。
 */
import { read, write } from '@/lib/kit';
import { scratch } from '../paper/sounds';

const KEY = 'wemee:math:cover';
type Label = Partial<Record<string, string>>;
/** 注音選字的 Enter 不是寫完了。Safari 送來時 isComposing 已經是 false，只剩 229 認得出來 */
const picking = (e: KeyboardEvent) => e.isComposing || e.keyCode === 229;

export function mountLabel(): void {
  const inputs = [...document.querySelectorAll<HTMLInputElement>('input[data-field]')];
  const saved = read<Label>(KEY, {}, (v) => !!v && typeof v === 'object');
  for (const el of inputs) {
    el.value = saved[el.dataset.field!] ?? '';
    el.addEventListener('input', () => {
      scratch(0.4);
      write(KEY, { ...read<Label>(KEY, {}), [el.dataset.field!]: el.value });
    });
    el.addEventListener('keydown', (e) => e.key === 'Enter' && !picking(e) && el.blur());
  }
}
