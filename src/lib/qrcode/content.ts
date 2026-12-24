/** 碼裡面寫的是什麼：網址、Wi-Fi、還是一段字 */

export interface Wifi {
  name: string;
  password: string;
}

export type Content =
  | { kind: 'url'; href: string; host: string }
  | ({ kind: 'wifi' } & Wifi)
  | { kind: 'text' };

export function contentOf(text: string): Content {
  const t = text.trim();
  // 只認 http(s)：tel:、upi:、javascript: 這些不替人打開，看清楚再自己複製
  if (/^https?:\/\/\S+$/i.test(t)) {
    try {
      const { href, host } = new URL(t);
      return { kind: 'url', href, host };
    } catch {
      return { kind: 'text' };
    }
  }
  const wifi = readWifi(t);
  return wifi ? { kind: 'wifi', ...wifi } : { kind: 'text' };
}

/** 手機相機認得的格式，掃了直接連線。名稱和密碼裡的 \ ; , : " 要跳脫 */
export function wifiText({ name, password }: Wifi): string {
  const safe = (s: string) => s.replace(/[\\;,:"]/g, '\\$&');
  return password ? `WIFI:T:WPA;S:${safe(name)};P:${safe(password)};;` : `WIFI:T:nopass;S:${safe(name)};;`;
}

export function readWifi(text: string): Wifi | null {
  if (!/^WIFI:/i.test(text)) return null;
  const field = (key: string) => {
    const found = new RegExp(`(?:^WIFI:|;)${key}:((?:\\\\.|[^;\\\\])*)`, 'i').exec(text);
    return found ? found[1].replace(/\\(.)/g, '$1') : '';
  };
  const name = field('S');
  return name ? { name, password: field('P') } : null;
}
