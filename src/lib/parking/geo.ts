/**
 * 停車記錄器的純邏輯層：距離計算、時間格式化、地圖連結。
 * 不碰 DOM、不碰 localStorage，方便測試。
 */

export interface ParkingRecord {
    id: string;
    /** 地下室收不到 GPS 時，lat、lng、accuracy 三個都是 null。舊版的紀錄一定有座標 */
    lat: number | null;
    lng: number | null;
    /** 定位誤差半徑（公尺） */
    accuracy: number | null;
    /** epoch milliseconds */
    timestamp: number;
    /** 備註，沒寫是空字串 */
    label: string;
    /** 2026-12 那一版自動記的，不是停車。現在不會再寫，讀到就不顯示 */
    passing?: true;
    /** 2026-12 那一版的停車費：每小時幾元、幾分鐘跳一次。現在沒有在用，留著不丟使用者的資料 */
    rate?: number;
    step?: 30 | 60;
}

export const placeOf = (r: ParkingRecord): (Coords & { accuracy: number }) | null =>
    r.lat === null || r.lng === null ? null : { lat: r.lat, lng: r.lng, accuracy: r.accuracy ?? Infinity };

export interface Coords {
    lat: number;
    lng: number;
}

/** 最多保留幾筆記錄，超過就丟掉最舊的 */
export const MAX_RECORDS = 100;

const EARTH_RADIUS_M = 6371008.8;

const toRadians = (deg: number): number => (deg * Math.PI) / 180;

/** 兩點間的大圓距離（公尺） */
export function haversineDistance(a: Coords, b: Coords): number {
    const dLat = toRadians(b.lat - a.lat);
    const dLng = toRadians(b.lng - a.lng);
    const lat1 = toRadians(a.lat);
    const lat2 = toRadians(b.lat);

    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 把公尺數講成人話：120 公尺 / 1.4 公里 / 20 公里 */
export function formatDistance(meters: number): string {
    if (meters < 1000) return `${Math.round(meters)} 公尺`;
    return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} 公里`;
}

/** 24 小時制的 HH:MM */
export function formatClock(timestamp: number): string {
    const d = new Date(timestamp);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 用當地時區把時間點壓成 YYYY-MM-DD，用來比是不是同一天 */
export function toDateKey(timestamp: number): string {
    const d = new Date(timestamp);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

/** 今天 / 昨天 / 07/23（週三） */
export function formatDateHeading(timestamp: number, now: number): string {
    const key = toDateKey(timestamp);
    if (key === toDateKey(now)) return '今天';

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (key === toDateKey(yesterday.getTime())) return '昨天';

    const d = new Date(timestamp);
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${mm}/${dd}（週${WEEKDAYS[d.getDay()]}）`;
}

/** Google Maps 官方 URL API：從目前位置步行導航過去 */
export function googleMapsWalkUrl({ lat, lng }: Coords): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
}

/** 存檔前的清理：新到舊排序並砍到上限 */
export function trimRecords(records: ParkingRecord[]): ParkingRecord[] {
    return [...records]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, MAX_RECORDS);
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** 從 localStorage 讀出來的東西不能信，逐筆驗過。新欄位壞了只丟那個欄位，不丟整筆 */
export function parseRecords(raw: unknown): ParkingRecord[] {
    if (!Array.isArray(raw)) return [];

    return raw.flatMap((item): ParkingRecord[] => {
        if (!item || typeof item !== 'object') return [];
        const { passing, rate, step, ...r } = item as Record<string, unknown>;
        const nowhere = r.lat === null && r.lng === null;
        const valid =
            typeof r.id === 'string' &&
            (nowhere || (isNumber(r.lat) && isNumber(r.lng) && typeof r.accuracy === 'number')) &&
            typeof r.timestamp === 'number' &&
            typeof r.label === 'string';
        if (!valid) return [];
        return [{
            ...(r as unknown as ParkingRecord),
            ...(passing === true && { passing }),
            ...(isNumber(rate) && rate > 0 && { rate }),
            ...((step === 30 || step === 60) && { step }),
        }];
    });
}

/** 車停在哪：最近一筆真的停車。records 要是新到舊 */
export const latestCar = (records: ParkingRecord[]): ParkingRecord | null => records.find((r) => !r.passing) ?? null;
