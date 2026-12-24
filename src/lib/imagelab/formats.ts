/** 認檔案、認格式。副檔名和 MIME 都可能是錯的，所以先看檔頭那幾個位元組 */

export type Kind = 'jpeg' | 'png' | 'webp' | 'gif' | 'avif' | 'bmp' | 'ico' | 'heic' | 'tiff' | 'svg' | 'unknown';
/** 存得出去的格式。三種都是瀏覽器自己會的 */
export type Format = 'jpeg' | 'webp' | 'png';

/** 部分檔案管理員只看副檔名，部分只看 MIME，兩種都要列 */
export const ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/x-icon,image/vnd.microsoft.icon,image/heic,image/heif,image/tiff,image/svg+xml,.jpg,.jpeg,.png,.webp,.gif,.avif,.bmp,.ico,.heic,.heif,.tif,.tiff,.svg';

export const FORMAT_NAME: Record<Format, string> = { jpeg: 'JPG', webp: 'WebP', png: 'PNG' };
export const KIND_NAME: Record<Kind, string> = {
  jpeg: 'JPG', png: 'PNG', webp: 'WebP', gif: 'GIF', avif: 'AVIF', bmp: 'BMP', ico: 'ICO', heic: 'HEIC', tiff: 'TIFF', svg: 'SVG', unknown: '圖片',
};

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** head 給檔案最前面幾百個位元組就夠 */
export function sniff(head: Uint8Array, name = '', type = ''): Kind {
  if (head[0] === 0xff && head[1] === 0xd8) return 'jpeg';
  if (ascii(head, 1, 4) === 'PNG') return 'png';
  if (ascii(head, 0, 4) === 'GIF8') return 'gif';
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 12) === 'WEBP') return 'webp';
  if (ascii(head, 0, 2) === 'BM') return 'bmp';
  if (head[0] === 0 && head[1] === 0 && (head[2] === 1 || head[2] === 2) && head[3] === 0 && head[4] > 0) return 'ico';
  if (['II*\0', 'MM\0*'].includes(ascii(head, 0, 4))) return 'tiff';
  if (ascii(head, 4, 8) === 'ftyp') {
    // mif1 是共用的外殼，裡面到底是 AV1 還是 HEVC 要看相容清單
    const brands = ascii(head, 8, Math.min(head.length, 64));
    if (/avi[fs]/.test(brands)) return 'avif';
    if (/hei[cxms]|hev[cxms]|mif1|msf1/.test(brands)) return 'heic';
  }
  if (/<svg[\s>]/i.test(ascii(head, 0, Math.min(head.length, 1024)))) return 'svg';
  // 檔頭認不得（例如前面有一長串註解的 SVG），最後才相信檔名
  const ext = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase() ?? '';
  if (ext === 'svg' || type === 'image/svg+xml') return 'svg';
  return 'unknown';
}

/** 會動的圖只留得下第一格，要先跟人說 */
export function isAnimated(kind: Kind, bytes: Uint8Array): boolean {
  if (kind === 'gif') {
    // 每一格前面都有一段 21 F9 04 的「圖像控制」
    let frames = 0;
    for (let i = 0; i < bytes.length - 2 && frames < 2; i++) if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4) frames++;
    return frames > 1;
  }
  if (kind === 'webp') return ascii(bytes, 12, 16) === 'VP8X' && (bytes[20] & 2) > 0;
  if (kind === 'png') return find(bytes.subarray(0, 4096), 'acTL') >= 0;
  if (kind === 'avif') return ascii(bytes, 8, 12) === 'avis';
  return false;
}

export function find(bytes: Uint8Array, tag: string, from = 0): number {
  const a = tag.charCodeAt(0);
  outer: for (let i = bytes.indexOf(a, from); i >= 0 && i <= bytes.length - tag.length; i = bytes.indexOf(a, i + 1)) {
    for (let j = 1; j < tag.length; j++) if (bytes[i + j] !== tag.charCodeAt(j)) continue outer;
    return i;
  }
  return -1;
}
