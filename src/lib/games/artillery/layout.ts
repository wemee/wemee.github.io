/**
 * 版面：戰場擺在畫面哪裡、平常的鏡頭、量角扇攤在哪。
 * 桌機與直式手機是兩種構圖：桌機是一幅橫的山水，手機是一張直的海報，
 * 上半留給天空與彈道，下半整塊黑紙是拉弓的地方。
 */
import type { BackdropLayout } from './backdrop';
import { SHEET } from './field';
import { clamp, lerp } from './random';
import type { Box, Camera } from './renderer';
import type { ArtilleryState } from './types';

export interface Layout {
    portrait: boolean;
    rest: Camera;
    /** 鏡頭最近能推到幾倍 */
    closest: number;
    backdrop: Omit<BackdropLayout, 'res'>;
    fan: { x: number; y: number; radius: number };
    /** 前景黑紙的上緣：手機是量角扇那一大塊，桌機只有放尺的那一條 */
    apron: number;
}

export function layoutOf(width: number, height: number, state: ArtilleryState): Layout {
    const { player, enemy } = state.turrets;
    const portrait = height > width * 1.05;
    const middle = (player.x + enemy.x) / 2;

    if (portrait) {
        const zoom = Math.min(width / (enemy.x - player.x + 236), 1.1);
        // 地面大約在畫面 55% 高：上面夠放高拋的彈道，下面是拇指的地盤
        const line = height * 0.545;
        const ground = 415;
        // 上面要留得下提示與兩個大數字，矮的手機就讓扇子小一點
        const top = Math.max(line + (height - line) * 0.42, line + 134);
        const radius = Math.min(width * 0.46, height - top - 34, 210);
        return {
            portrait,
            rest: { x: middle, y: ground + (height / 2 - line) / zoom, zoom },
            closest: Math.max(0.92, zoom * 2),
            backdrop: { width, height, horizon: line - 4, unit: Math.min(0.95, width / 430) },
            fan: { x: width * 0.72, y: top, radius },
            apron: line + 54,
        };
    }

    // 手機橫著拿：沒有地方放尺，全靠拖曳
    const dock = height < 500 ? 30 : 92;
    const zoom = Math.min(width / Math.max(1012, enemy.x - player.x + 236), (height - dock) / 540);
    // 最低的地面（486）要露在控制列上面，天空盡量留大
    const ground = 470;
    const line = height - dock - 40;
    return {
        portrait,
        rest: { x: middle, y: ground + (height / 2 - line) / zoom, zoom },
        closest: zoom * 1.8,
        backdrop: { width, height, horizon: line - 52 * zoom, unit: Math.min(width / 1280, height / 720) },
        fan: { x: width * 0.3, y: height * 0.42, radius: Math.min(190, height * 0.42) },
        apron: height - dock,
    };
}

/** 畫面座標 → 世界座標 */
export function worldOf(point: { x: number; y: number }, width: number, height: number, camera: Camera): { x: number; y: number } {
    return {
        x: camera.x + (point.x - width / 2) / camera.zoom,
        y: camera.y + (point.y - height / 2) / camera.zoom,
    };
}

/** 畫面縮得很小（手機看全景）時把人放大一點，不然只剩一個點 */
export const growOf = (zoom: number) => clamp(0.62 / zoom, 1, 1.42);

/** 差多少的那張紙條有多高 */
export const LABEL_H = 26;
/** 紙條的中心在落點下面幾 px。推得很近的時候，站在斜坡上的腳會伸到落點底下，要再讓一點 */
export const labelDrop = (zoom: number) => 34 + Math.max(0, zoom - 1) * 11;
/** 旗桿頂離地多高（人物自己的單位） */
const POLE = 98;
/** 紙條和人離紙邊、名牌至少這麼遠 */
const AIR = 9;

export interface Ending {
    width: number;
    height: number;
    /** 結局那張紙的上緣（CSS px） */
    sheet: number;
    /** 名牌 */
    plates: Box[];
    /** 想對著哪裡、多近。上下由這裡決定 */
    wish: { x: number; zoom: number };
    /** 一定要整個看得到的人，和最後一發的落點 */
    actors: { x: number; y: number }[];
    landing: { x: number; y: number } | null;
}

/**
 * 結局的取景。紙有多高要看上面寫了幾行、按鈕折了幾排，所以是量出來的，不是猜的。
 * 地面貼著紙的上緣，天空盡量留給那些線；上面頂到名牌、下面頂到紙的時候，把鏡頭拉遠到放得下為止。
 */
export function endingCamera({ width, height, sheet, plates, wish, actors, landing }: Ending): Camera {
    /** 這一段橫向範圍裡，最低的遮蔽物到哪 */
    const ceiling = (x: number, half: number) => plates.reduce((y, p) => (x + half > p.x && x - half < p.x + p.w ? Math.max(y, p.y + p.h) : y), 66);
    /** 再遠就看得到戰場那張紙的左右邊了 */
    const widest = Math.max(wish.zoom * 0.6, width / (SHEET.width - 80));
    for (let zoom = wish.zoom; ; zoom -= wish.zoom * 0.02) {
        // 畫面上的 y = 世界的 y * zoom + shift。每樣東西都限制了 shift 最小、最大能是多少
        let [low, high] = [-Infinity, Infinity];
        const keep = (x: number, half: number, y: number, top: number, bottom: number) => {
            const sx = width / 2 + (x - wish.x) * zoom;
            if (sx < -half || sx > width + half) return;
            low = Math.max(low, ceiling(clamp(sx, half, width - half), half) + AIR - top - y * zoom);
            high = Math.min(high, sheet - AIR - bottom - y * zoom);
        };
        const size = growOf(zoom) * zoom;
        for (const a of actors) keep(a.x, 66 * size, a.y, -POLE * size, 4 * size);
        // 字最長的那種大約 200px 寬；打得太遠、落在畫面外的，字會貼在邊上
        if (landing) keep(clamp(landing.x, wish.x - width / 2 / zoom, wish.x + width / 2 / zoom), 100, landing.y, labelDrop(zoom) - LABEL_H / 2, labelDrop(zoom) + LABEL_H / 2);
        if (low <= high || zoom * 0.98 < widest) return { x: wish.x, y: (height / 2 - lerp(high, Math.min(low, high), 0.12)) / zoom, zoom };
    }
}
