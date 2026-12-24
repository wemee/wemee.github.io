/**
 * 截圖是幾點截的。截圖裡的「剩餘時間」是那一刻的，所以要從那一刻算，不是從現在算。
 * 依可信度：檔名（Android、Mac 都寫到秒）→ 圖檔裡的 EXIF／XMP（iPhone）→ 檔案的修改時間。
 */

const local = (y: string, mo: string, d: string, h: string, mi: string, s: string): number | null => {
  const at = new Date(+y, +mo - 1, +d, +h, +mi, +s).getTime();
  return Number.isFinite(at) && +mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 && +h < 24 && +mi < 60 && +s < 60 ? at : null;
};

/** Screenshot_20260424-131502.png、Screenshot_2026-04-24-13-15-02-88_….jpg、截圖 2026-04-24 下午1.15.02.png */
export function timeInName(name: string): number | null {
  const plain = /(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)[-_ T.]*(\d\d)[-_.:]?(\d\d)[-_.:]?(\d\d)(?!\d{3})/.exec(name);
  if (plain) return local(plain[1], plain[2], plain[3], plain[4], plain[5], plain[6]);
  const mac = /(20\d\d)-(\d\d)-(\d\d)\D*?(上午|下午|凌晨|中午|晚上|清晨|早上)?\s*(\d{1,2})\.(\d\d)\.(\d\d)(?:\s*([AP]M))?/.exec(name);
  if (!mac) return null;
  const [, y, mo, d, half, h, mi, s, ampm] = mac;
  const pm = ampm === 'PM' || half === '下午' || half === '晚上' || half === '中午';
  const hour = half || ampm ? (+h % 12) + (pm ? 12 : 0) : +h;
  return local(y, mo, d, String(hour), mi, s);
}

/** 直接在檔頭裡找 EXIF 的「2026:04-24 13:15:02」或 XMP 的 DateCreated，不完整解析 */
export function timeInBytes(bytes: Uint8Array): number | null {
  const text = new TextDecoder('latin1').decode(bytes);
  const xmp = /(?:DateCreated|DateTimeOriginal|CreateDate)(?:="|>)(20\d\d)-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)/.exec(text);
  const exif = /(20\d\d):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)\0/.exec(text);
  const hit = exif ?? xmp;
  return hit && local(hit[1], hit[2], hit[3], hit[4], hit[5], hit[6]);
}

/** null 是真的不知道 */
export async function timeOfShot(file: File, now: number): Promise<number | null> {
  // 時鐘不同步或亂寫的日期不能信：只收過去兩天內的
  const sane = (at: number | null) => (at !== null && at <= now + 2000 && now - at < 2 * 86_400_000 ? at : null);
  const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  // iPhone 的相簿交出來的檔案，修改時間是「剛剛轉檔的時候」，太新的不算數
  const modified = now - file.lastModified > 4000 ? file.lastModified : null;
  return sane(timeInName(file.name)) ?? sane(timeInBytes(head)) ?? sane(modified);
}
