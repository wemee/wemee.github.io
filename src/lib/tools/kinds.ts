/**
 * 「這個東西，誰會處理？」洞洞板用這張表決定哪些工具亮起來，順序就是推薦順序。
 * 工具多會了一種格式，改這裡，牆就知道了。
 */
import { isValidTaxId } from '@/lib/testdata/taxId';

export type Kind = 'image' | 'heic' | 'tiff' | 'svg' | 'text' | 'url' | 'number' | 'other';

export interface Taker {
  id: string;
  /** 它會幫你做什麼，寫在亮起來的標籤上 */
  does: string;
}

const EXT: [RegExp, Kind][] = [
  [/\.(heic|heif)$/i, 'heic'],
  [/\.(tif|tiff)$/i, 'tiff'],
  [/\.svg$/i, 'svg'],
  [/\.(jpe?g|png|webp|gif|avif|bmp|ico)$/i, 'image'],
  [/\.(txt|md|markdown|html?|csv|tsv|json|log|srt|ya?ml|xml)$/i, 'text'],
];

/**
 * 先看副檔名再看 MIME：Windows 與部分瀏覽器給 HEIC、TIFF 的 type 是空字串。
 * 拖曳途中瀏覽器只肯給 type、不給檔名，所以 name 可以省略。
 */
export function kindOf({ name = '', type = '' }: { name?: string; type?: string }): Kind {
  for (const [ext, kind] of EXT) if (ext.test(name)) return kind;
  if (/^image\/hei[cf]/.test(type)) return 'heic';
  if (/^image\/(x-)?tiff?$/.test(type)) return 'tiff';
  if (type === 'image/svg+xml') return 'svg';
  if (/^image\/(jpeg|png|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon)$/.test(type)) return 'image';
  if (/^text\/|^application\/(json|xml)$/.test(type)) return 'text';
  return 'other';
}

/** 20261224 這種。前後兩百年以內才像日期 */
function looksLikeDate(t: string): boolean {
  const [y, m, d] = [Number(t.slice(0, 4)), Number(t.slice(4, 6)), Number(t.slice(6))];
  return y >= 1900 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();
}

/** 貼上來的文字是網址、號碼（卡號、身分證字號、統編），還是一段話 */
export function kindOfText(text: string): Kind {
  const t = text.trim();
  if (/^(https?:\/\/|www\.)\S+$/i.test(t)) return 'url';
  if (/^[\d -]+$/.test(t) && /^\d{12,19}$/.test(t.replace(/[ -]/g, ''))) return 'number';
  if (/^[A-Z][1289]\d{8}$/i.test(t)) return 'number'; // 8、9 是新式居留證
  // 8 個數字什麼都可能是：檢查碼過了、又不像日期，才當作統編
  if (isValidTaxId(t) && !looksLikeDate(t)) return 'number';
  return 'text';
}

export interface Hint {
  /** 掃過了：圖裡有 QR 碼／沒有。沒給代表還不知道 */
  qr?: boolean;
  /** 幾乎沒有顏色、非黑即白，可能是手寫字 */
  scribble?: boolean;
  /** 文字有多長；太長塞不進 QR 碼 */
  length?: number;
}

export function whoTakes(kind: Kind, { qr, scribble, length = 0 }: Hint = {}): Taker[] {
  const print = { id: 'id-photo', does: '排成一張 4×6 去印' };
  const makeQr = { id: 'qrcode', does: '變成一張 QR 碼' };
  switch (kind) {
    case 'image': {
      const list = [{ id: 'image-lab', does: '壓小、裁切、轉檔' }, print];
      if (qr) list.unshift({ id: 'qrcode', does: '讀出裡面的 QR 碼' });
      else if (qr === undefined) list.push({ id: 'qrcode', does: '有 QR 碼的話，讀出來' });
      if (scribble && !qr) list.push({ id: 'digit-recognition', does: '猜你寫的是幾' });
      return list;
    }
    case 'heic':
      return [{ id: 'image-lab', does: '轉成 JPG，到處都能開' }, print];
    case 'tiff':
      return [{ id: 'image-lab', does: '轉成 JPG 或 PNG' }, print];
    case 'svg':
      return [{ id: 'image-lab', does: '轉成 PNG' }];
    case 'text': {
      const list = [{ id: 'notepad', does: '開成一張新的筆記' }, { id: 'todo', does: '一行變一件事' }];
      if (length > 0 && length <= 300) list.push(makeQr);
      return list;
    }
    case 'url':
      return [makeQr, { id: 'notepad', does: '先記下來' }];
    case 'number':
      return [{ id: 'test-data', does: '驗驗看檢查碼' }, { id: 'notepad', does: '先記下來' }];
    case 'other':
      return [];
  }
}

/** 還拖在手上、只看得到 MIME 的時候，先猜誰會處理。放手看到檔名才定案 */
export function maybeTakes(types: string[]): Taker[] {
  // Safari 放手前什麼都不說：收檔案的全部先準備
  if (!types.length) return [...whoTakes('image'), ...whoTakes('text')];
  const kind = types.map((type) => kindOf({ type })).find((k) => k !== 'other');
  if (kind) return whoTakes(kind);
  // 認不得的多半是 HEIC、TIFF，先當圖片
  return types.includes('') ? whoTakes('image') : [];
}
