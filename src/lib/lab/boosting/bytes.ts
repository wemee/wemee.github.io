/** base64 → 位元組。資料小到不值得多一次下載，直接放在 json 裡 */
export const bytes = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
