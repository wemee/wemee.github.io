/** 等資料載好。載不到就在 Out 留一句話、回傳 null，不要讓整格壞在半路。 */
import { INK } from '../colors';

export async function ready<T>(out: { el: HTMLElement; thumb: boolean }, work: Promise<T>): Promise<T | null> {
  try {
    const got = await work;
    out.el.querySelector('[data-missing]')?.remove();
    return got;
  } catch {
    if (!out.thumb && !out.el.querySelector('[data-missing]')) {
      const p = document.createElement('p');
      p.dataset.missing = '';
      p.style.color = INK.text;
      p.textContent = '資料載不到。檢查一下網路，再拖一次就會重試。';
      out.el.append(p);
    }
    return null;
  }
}

/** 只載一次；失敗的不要記著，下次再試 */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | undefined;
  return () =>
    (loading ??= load().catch((e) => {
      loading = undefined;
      throw e;
    }));
}

export async function bytes(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} 載不到（${res.status}）`);
  return res.arrayBuffer();
}
