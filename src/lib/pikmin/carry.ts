/** 帶出去：行事曆檔、傳給朋友的連結 */
import { BEDS, type Bed } from './beds';
import { clock } from './time';

const utc = (at: number) => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const escape = (text: string) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');

/** RFC 5545 一行不能超過 75 位元組，中文一個字 3 位元組 */
function fold(line: string): string {
  const out: string[] = [];
  let part = '';
  let size = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > 73) {
      out.push(part);
      part = '';
      size = 0;
    }
    part += char;
    size += bytes;
  }
  return [...out, part].join('\r\n ');
}

export interface Pop {
  name: string;
  at: number;
}

/** 每朵一個行程，提早一分鐘叫一次、冒的時候再叫一次 */
export function calendar(pops: Pop[], now: number): string {
  const events = pops.flatMap(({ name, at }) => [
    'BEGIN:VEVENT',
    `UID:${at}-${[...name].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7).toString(36)}@wemee.github.io`,
    `DTSTAMP:${utc(now)}`,
    `DTSTART:${utc(at)}`,
    `DTEND:${utc(at + 5 * 60_000)}`,
    `SUMMARY:${escape(name)} 冒菇`,
    ...[['-PT1M', '再 1 分鐘'], ['PT0S', '冒了']].flatMap(([when, what]) => [
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `TRIGGER:${when}`,
      `DESCRIPTION:${escape(name)}：${what}`,
      'END:VALARM',
    ]),
    'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//wemee.github.io//pikmin-t3//ZH', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR', '']
    .map(fold)
    .join('\r\n');
}

/** 名字放在 # 後面，不會送到伺服器 */
export const toHash = (pops: (Pop & { kind: number })[]): string =>
  `#k=${pops.map(({ name, at, kind }) => [Math.round(at / 1000).toString(36), kind.toString(36), encodeURIComponent(name)].join('.')).join('/')}`;

export function fromHash(hash: string): (Pop & { kind: number })[] {
  const body = /^#k=(.+)$/.exec(hash)?.[1];
  if (!body) return [];
  return body
    .split('/')
    .slice(0, BEDS)
    .flatMap((part) => {
      const [, at, kind, name] = /^([0-9a-z]{5,8})\.([0-9a-z])\.(.*)$/.exec(part) ?? [];
      if (!at) return [];
      let title = '';
      try {
        title = decodeURIComponent(name);
      } catch {
        // 聊天軟體把連結切斷了：時間還是對的，名字就不要了
      }
      return [{ at: parseInt(at, 36) * 1000, kind: parseInt(kind, 36) % BEDS, name: title.slice(0, 40) }];
    });
}

/** 貼到聊天室看得懂的文字 */
export const toText = (pops: Pop[], now: number): string => pops.map(({ name, at }) => `${clock(at, now)} ${name}`).join('\n');

export const popsOf = (beds: Bed[], nameOf: (bed: Bed) => string, now: number): (Pop & { kind: number })[] =>
  beds
    .filter((b) => b.at !== null && b.at > now)
    .sort((a, b) => a.at! - b.at!)
    .map((b) => ({ name: nameOf(b), at: b.at!, kind: b.kind }));
