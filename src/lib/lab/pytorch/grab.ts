import type { Out } from '@/lib/lab/live/out';

/** 下載這一格要的小資料，交給 read 整理好。沒下載成功就在 Out 裡說清楚，回傳 null */
export async function grab<T>(out: Out<any>, names: string[], read: (files: Response[]) => Promise<T>): Promise<T | null> {
  try {
    const files = await Promise.all(names.map((name) => fetch(`/lab/data/${name}`, { signal: out.signal })));
    const bad = files.find((f) => !f.ok);
    if (bad) throw new Error(`${bad.url} 回了 ${bad.status}`);
    return await read(files);
  } catch (e) {
    if (out.signal.aborted) return null;
    console.warn('這一格的資料沒下載成功', e);
    out.print()('資料沒有下載成功。看一下網路，再重新整理一次。');
    return null;
  }
}
