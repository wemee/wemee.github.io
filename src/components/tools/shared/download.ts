/** 下載、檔名、檔案大小 */

const EXT_OF: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif',
  'image/bmp': 'bmp', 'image/tiff': 'tiff', 'image/svg+xml': 'svg', 'application/pdf': 'pdf', 'application/zip': 'zip',
  'text/plain': 'txt', 'text/html': 'html', 'text/csv': 'csv', 'text/calendar': 'ics', 'application/json': 'json',
};
const SAME = [['jpg', 'jpeg'], ['tif', 'tiff'], ['htm', 'html']];

/**
 * 讓副檔名和真正的格式一致。瀏覽器不會輸出某種格式時會默默給 PNG（Safari 的 WebP），
 * 照原本想的副檔名存，別人就打不開。認不得的格式不動。
 *   fileName('IMG_2041.HEIC', blob, '-small') → 'IMG_2041-small.jpg'
 */
export function fileName(name: string, content: { type: string }, suffix = ''): string {
  const ext = EXT_OF[content.type.split(';')[0].trim().toLowerCase()];
  // 「v1.2 截圖」的點不是副檔名
  const [, base, old = ''] = /^(.+?)(?:\.([a-z0-9]{1,8}))?$/i.exec(name) ?? [name, name];
  const keep = !ext || ext === old.toLowerCase() || SAME.some((s) => s.includes(ext) && s.includes(old.toLowerCase()));
  const end = keep ? old : ext;
  return `${base}${suffix}${end && `.${end}`}`;
}

/** 存成檔案。字串當成 UTF-8 文字；副檔名會自動改成和內容一致 */
export function download(content: Blob | string, name: string): void {
  const blob = typeof content === 'string' ? new Blob([content], { type: 'text/plain;charset=utf-8' }) : content;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  // 文字檔可能是 .csv、.sql、.ics，都是使用者指定的，不要改成 .txt
  link.download = blob.type.startsWith('text/plain') ? name : fileName(name, blob);
  link.click();
  // 馬上回收的話 Safari 會下載到空檔
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** 4.8 MB、312 KB、96 B。用 1000 進位，和 macOS、手機相簿顯示的一樣 */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`;
  const mb = bytes / 1e6;
  return mb < 999.95 ? `${mb.toFixed(mb < 100 ? 1 : 0)} MB` : `${(mb / 1000).toFixed(1)} GB`;
}
