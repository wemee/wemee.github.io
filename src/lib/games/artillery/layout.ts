/**
 * 版面：戰場擺在畫面哪裡、平常的鏡頭、量角扇攤在哪。
 * 桌機與直式手機是兩種構圖：桌機是一幅橫的山水，手機是一張直的海報，
 * 上半留給天空與彈道，下半整塊黑紙是拉弓的地方。
 */
import type { BackdropLayout } from './backdrop';
import type { Camera } from './renderer';
import type { ArtilleryState } from './types';

export interface Layout {
    portrait: boolean;
    rest: Camera;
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
