/**
 * 分享。要在使用者點擊的處理函式裡呼叫，瀏覽器才會放行。
 *   const result = await share({ text: '我活了 312 層', url: location.href });
 *   if (result === 'copied') 提示('已複製，貼給朋友吧');
 *   await shareCanvas(canvas, { text: '我活了 312 層', name: 'stairs.png' });
 *   await shareFile(file, { text: '圓圈照著描的' });   // GIF、CSV……已經做好的檔案
 */

/**
 * shared：開了系統的分享面板。copied：沒有面板，改成複製到剪貼簿。
 * downloaded：檔案分享不了，改成下載。cancelled：使用者自己關掉，什麼都不要做。
 */
export type ShareResult = 'shared' | 'copied' | 'downloaded' | 'cancelled' | 'failed';

export interface ShareContent {
  text: string;
  title?: string;
  url?: string;
  files?: File[];
}

export async function share(content: ShareContent): Promise<ShareResult> {
  const result = await systemShare(content);
  if (result) return result;
  // 要給的是檔案，複製一段文字不算給到。檔案用 shareFile，分享不了會改成下載
  if (content.files?.length) return 'failed';
  try {
    await navigator.clipboard.writeText([content.text, content.url].filter(Boolean).join('\n'));
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** 把 canvas 現在的畫面變成圖檔：手機開分享面板，用滑鼠的裝置和不能分享檔案的瀏覽器直接下載 */
export async function shareCanvas(
  canvas: HTMLCanvasElement,
  { name = 'share.png', ...content }: Omit<ShareContent, 'files'> & { name?: string },
): Promise<ShareResult> {
  let file: File;
  try {
    file = await canvasToFile(canvas, name);
  } catch {
    return 'failed';
  }
  return shareFile(file, content);
}

/** 把做好的檔案交給使用者：手機開分享面板，用滑鼠的裝置和不能分享檔案的瀏覽器直接下載 */
export async function shareFile(file: File, content: Omit<ShareContent, 'files'>): Promise<ShareResult> {
  // 桌機 Chrome 也有分享面板，但在桌機按「存圖」的人要的是檔案
  const mouse = globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
  const result = mouse ? null : await systemShare({ ...content, files: [file] });
  if (result) return result;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  // 馬上回收的話 Safari 會下載到空檔
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return 'downloaded';
}

/** 副檔名是 .jpg 就輸出 JPEG，其他是 PNG */
export function canvasToFile(canvas: HTMLCanvasElement, name = 'share.png'): Promise<File> {
  const type = /\.jpe?g$/i.test(name) ? 'image/jpeg' : 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(new File([blob], name, { type })) : reject(new Error('canvas 轉不成圖檔'))),
      type,
      0.92,
    );
  });
}

/** 回 null 代表這個瀏覽器做不到，要走退路 */
async function systemShare(content: ShareContent): Promise<ShareResult | null> {
  if (!navigator.share || (content.files && !navigator.canShare?.(content))) return null;
  try {
    await navigator.share(content);
    return 'shared';
  } catch (error) {
    return (error as Error).name === 'AbortError' ? 'cancelled' : null;
  }
}
