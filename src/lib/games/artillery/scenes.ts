/**
 * 七個時刻。每一個是一盒點了燈的剪紙：最後面是光，往前一張比一張暗。
 * 這裡只有資料，怎麼剪、怎麼疊在 backdrop.ts。
 *
 * 座標：背景用自己的單位，x=0 是畫面正中央、y=0 是地平線、往上是負的，
 * 桌機 1280 寬時一單位約等於一個 CSS px。
 */
import type { TerrainKind } from './terrain';

export type Weather = 'none' | 'rain' | 'fog' | 'lanterns' | 'waves' | 'stars';
export type Ambience = 'birds' | 'cicadas' | 'storm' | 'sea' | 'crickets' | 'drips' | 'festival';
export type RidgeStyle = 'round' | 'jag' | 'peak' | 'mesa' | 'island';
export type Prop = 'pine' | 'tree' | 'palm' | 'bamboo' | 'pylon' | 'house' | 'temple' | 'windmill' | 'rows';

export interface SheetSpec {
    color: string;
    /** 地平線以上：稜線的大致高度與起伏 */
    rise: number;
    swing: number;
    style: RidgeStyle;
    /** 0 是無限遠、1 是跟戰場同一層，決定鏡頭移動時跟著動多少 */
    depth: number;
    props?: { kind: Prop; count: number; size: number }[];
    /** 中央那座主峰，給構圖用 */
    hero?: { x: number; height: number; width: number };
}

export interface Scene {
    id: TerrainKind;
    /** 直書題字：時刻與地方 */
    moment: string;
    place: string;
    /** 光源（太陽、月亮、廟口的燈） */
    light: { x: number; y: number; r: number; color: string };
    /** 天空的紙，從最靠近光的往外 */
    sky: string[];
    sheets: SheetSpec[];
    /** 戰場那張紙，近乎全黑 */
    ink: string;
    /** 逆光時紙邊透出來的那一條亮 */
    rim: string;
    /** 戰場紙上的鏤空透出來的光 */
    carve: string;
    /** 山谷裡的霧氣 */
    haze: string;
    /** 疊在天空上的字用什麼顏色 */
    text: string;
    weather: Weather;
    ambience: Ambience;
}

export const SCENES: Record<TerrainKind, Scene> = {
    tea: {
        id: 'tea',
        moment: '日出',
        place: '茶山',
        light: { x: 130, y: -190, r: 74, color: '#fffbe6' },
        sky: ['#ffeebb', '#ffdc93', '#fdc171', '#f9a35c', '#f0854e', '#e36a47'],
        sheets: [
            { color: '#f0894f', rise: 150, swing: 60, style: 'peak', depth: 0.1, hero: { x: -330, height: 250, width: 250 } },
            { color: '#d9613f', rise: 105, swing: 46, style: 'round', depth: 0.2, hero: { x: 420, height: 190, width: 240 }, props: [{ kind: 'pylon', count: 4, size: 46 }] },
            { color: '#ae3f3c', rise: 74, swing: 34, style: 'round', depth: 0.34, props: [{ kind: 'rows', count: 1, size: 9 }, { kind: 'palm', count: 9, size: 44 }] },
            { color: '#6e2836', rise: 34, swing: 26, style: 'round', depth: 0.55, props: [{ kind: 'tree', count: 22, size: 24 }, { kind: 'house', count: 3, size: 26 }] },
        ],
        ink: '#26101f',
        rim: '#ffcf87',
        carve: '#c04a3c',
        haze: '#ffc98a',
        text: '#4a1626',
        weather: 'none',
        ambience: 'birds',
    },
    badland: {
        id: 'badland',
        moment: '正午',
        place: '惡地',
        light: { x: -60, y: -400, r: 50, color: '#ffffff' },
        sky: ['#fbfbe4', '#e8f1d2', '#c9e6cb', '#9fd6c6', '#6fc0ba', '#47a5a9'],
        sheets: [
            { color: '#a9d2b8', rise: 170, swing: 60, style: 'jag', depth: 0.1 },
            { color: '#74ac9c', rise: 128, swing: 58, style: 'jag', depth: 0.2, hero: { x: -380, height: 220, width: 200 } },
            { color: '#41817f', rise: 84, swing: 46, style: 'jag', depth: 0.34, hero: { x: 440, height: 170, width: 180 } },
            { color: '#1d5157', rise: 34, swing: 34, style: 'jag', depth: 0.55, props: [{ kind: 'bamboo', count: 10, size: 46 }] },
        ],
        ink: '#0a2229',
        rim: '#f1fbd6',
        carve: '#3d8684',
        haze: '#e4f3d2',
        text: '#0d3239',
        weather: 'none',
        ambience: 'cicadas',
    },
    peak: {
        id: 'peak',
        moment: '雷雨',
        place: '高山',
        light: { x: 210, y: -265, r: 0, color: '#e8f0f2' },
        sky: ['#b9c7cf', '#96a8b6', '#74889b', '#566b82', '#3e5068', '#2c3b52'],
        sheets: [
            { color: '#7d91a3', rise: 190, swing: 80, style: 'peak', depth: 0.1, hero: { x: 60, height: 360, width: 260 } },
            { color: '#566a82', rise: 130, swing: 60, style: 'peak', depth: 0.2, hero: { x: -420, height: 280, width: 240 } },
            { color: '#374863', rise: 90, swing: 44, style: 'peak', depth: 0.34, hero: { x: 470, height: 200, width: 200 }, props: [{ kind: 'pine', count: 26, size: 40 }] },
            { color: '#1f2b43', rise: 36, swing: 26, style: 'jag', depth: 0.55, props: [{ kind: 'pine', count: 34, size: 58 }] },
        ],
        ink: '#0b1220',
        rim: '#c9dbe4',
        carve: '#3b5373',
        haze: '#a9bcc8',
        text: '#f3f7f8',
        weather: 'rain',
        ambience: 'storm',
    },
    coast: {
        id: 'coast',
        moment: '黃昏',
        place: '海邊',
        light: { x: -110, y: -46, r: 108, color: '#fff3b8' },
        sky: ['#ffd98a', '#ffb673', '#fb8b6a', '#e46272', '#b84480', '#7d3480'],
        sheets: [
            { color: '#d95f78', rise: 26, swing: 18, style: 'island', depth: 0.1, hero: { x: 330, height: 130, width: 190 } },
            { color: '#a8407b', rise: 10, swing: 12, style: 'island', depth: 0.2, hero: { x: -470, height: 180, width: 210 }, props: [{ kind: 'windmill', count: 4, size: 120 }] },
            { color: '#6b2c6f', rise: 4, swing: 10, style: 'island', depth: 0.34, hero: { x: 560, height: 150, width: 170 }, props: [{ kind: 'palm', count: 5, size: 52 }] },
        ],
        ink: '#1f0d2f',
        rim: '#ffd592',
        carve: '#8a3a80',
        haze: '#ffb98a',
        text: '#fff3dc',
        weather: 'waves',
        ambience: 'sea',
    },
    canyon: {
        id: 'canyon',
        moment: '月夜',
        place: '峽谷',
        light: { x: 170, y: -290, r: 92, color: '#fbf6de' },
        sky: ['#c3d5dc', '#8fb0c6', '#5f89ad', '#3d668f', '#274a74', '#18335a'],
        sheets: [
            { color: '#56809f', rise: 160, swing: 46, style: 'mesa', depth: 0.1, hero: { x: -300, height: 250, width: 220 } },
            { color: '#375e84', rise: 112, swing: 50, style: 'mesa', depth: 0.2, hero: { x: 430, height: 230, width: 200 } },
            { color: '#213f66', rise: 70, swing: 40, style: 'mesa', depth: 0.34, hero: { x: -520, height: 190, width: 200 }, props: [{ kind: 'temple', count: 1, size: 60 }] },
            { color: '#132845', rise: 30, swing: 26, style: 'jag', depth: 0.55, props: [{ kind: 'pine', count: 20, size: 48 }] },
        ],
        ink: '#070f20',
        rim: '#dbe9ee',
        carve: '#2f557f',
        haze: '#86a9c2',
        text: '#f7f5e6',
        weather: 'stars',
        ambience: 'crickets',
    },
    bamboo: {
        id: 'bamboo',
        moment: '大霧',
        place: '竹林',
        light: { x: 90, y: -250, r: 60, color: '#fffff4' },
        sky: ['#f1f1de', '#e2e7d1', '#cfd9c1', '#bbcab1', '#a8baa2', '#95aa94'],
        sheets: [
            { color: '#b9c8ad', rise: 170, swing: 50, style: 'round', depth: 0.1, hero: { x: 260, height: 260, width: 250 } },
            { color: '#93a88f', rise: 60, swing: 40, style: 'round', depth: 0.2, props: [{ kind: 'bamboo', count: 26, size: 230 }] },
            { color: '#5f7a69', rise: 40, swing: 30, style: 'round', depth: 0.36, props: [{ kind: 'bamboo', count: 15, size: 300 }] },
            { color: '#2f4a42', rise: 16, swing: 16, style: 'round', depth: 0.6, props: [{ kind: 'bamboo', count: 7, size: 190 }] },
        ],
        ink: '#12221f',
        rim: '#f4f6e2',
        carve: '#4e6f60',
        haze: '#e9eeda',
        text: '#1c332d',
        weather: 'fog',
        ambience: 'drips',
    },
    valley: {
        id: 'valley',
        moment: '元宵',
        place: '山谷',
        light: { x: 0, y: -30, r: 0, color: '#ffd06b' },
        sky: ['#f08a45', '#b9503f', '#7c3148', '#54254a', '#3a1d45', '#28163a'],
        sheets: [
            { color: '#6f2f49', rise: 210, swing: 60, style: 'peak', depth: 0.1, hero: { x: -260, height: 300, width: 260 } },
            { color: '#55254a', rise: 130, swing: 56, style: 'round', depth: 0.2, hero: { x: 420, height: 250, width: 260 } },
            { color: '#3d1c43', rise: 66, swing: 36, style: 'round', depth: 0.34, props: [{ kind: 'temple', count: 1, size: 84 }, { kind: 'house', count: 14, size: 36 }] },
            { color: '#281439', rise: 26, swing: 22, style: 'round', depth: 0.55, props: [{ kind: 'tree', count: 18, size: 26 }, { kind: 'house', count: 6, size: 40 }] },
        ],
        ink: '#12091f',
        rim: '#ffb65e',
        carve: '#93414a',
        haze: '#e27a45',
        text: '#ffeccb',
        weather: 'lanterns',
        ambience: 'festival',
    },
};
