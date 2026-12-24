import { decodeTiff, Unsupported } from './tiff';

self.onmessage = async ({ data }: MessageEvent<ArrayBuffer>) => {
  const post = (message: object, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer);
  try {
    const page = decodeTiff(data);
    if (!page) return post({ error: '這個 TIFF 裡面沒有圖' });
    const drawn = await createImageBitmap(new ImageData(page.data, page.w, page.h));
    post({ drawn, pages: page.pages }, [drawn]);
  } catch (error) {
    post({ error: error instanceof Unsupported ? `這種 TIFF 我不會開（${error.message}比較特別）。先另存成一般的 TIFF 或 PNG 再丟進來` : '這個 TIFF 打不開，檔案可能壞了' });
  }
};
