/**
 * 讀彈道的小工具：差多少、落在哪、怎麼說。純函式。
 */
import type { ArtilleryCore } from './ArtilleryCore';
import { METRES_PER_UNIT } from './config';
import type { ShotOutcome, ShotResult, Side, Vec2 } from './types';

export const metres = (units: number) => Math.round(Math.abs(units) * METRES_PER_UNIT);

export interface Reading {
    /** 沿著開砲方向的誤差（單位），負的是打不夠遠；飛出場外是 null */
    error: number | null;
    /** 刻在紙上的話 */
    label: string;
    /** 量角扇上的短版 */
    short: string;
}

/** 這一發差在哪。目標用開火當下的位置，不是被震退之後的 */
export function readShot(core: ArtilleryCore, shot: ShotOutcome): Reading {
    const target: Side = shot.shooter === 'player' ? 'enemy' : 'player';
    const facing = core.facingOf(shot.shooter);
    if (!shot.impact) return { error: null, label: '飛出去了', short: '飛走' };

    const from = shot.knockback[target].from;
    const error = (shot.impact.x - from.x) * facing;
    if (shot.hitTurret === target) return { error, label: `正中，傷 ${shot.damage[target]}`, short: '中' };
    if (shot.damage[shot.shooter] > 0) return { error, label: '打到自己', short: '自己' };

    const gap = metres(error);
    const side = error < 0 ? '近' : '遠';
    if (shot.damage[target] > 0) {
        const where = gap === 0 ? '擦到' : `${side}了 ${gap} 公尺`;
        return { error, label: `${where}，傷 ${shot.damage[target]}`, short: `${side} ${gap}` };
    }
    const { seaY } = core.getState();
    if (seaY !== null && shot.impact.y >= seaY - 1) return { error, label: `落海，${side}了 ${gap} 公尺`, short: `${side} ${gap}` };
    if (error < 0 && freeLanding(shot, from.y) * facing - shot.impact.x * facing > 80) {
        return { error, label: `撞山，還差 ${gap} 公尺`, short: '撞山' };
    }
    return { error, label: `${side}了 ${gap} 公尺`, short: `${side} ${gap}` };
}

/** 如果沒有山擋著，會落在 y 這個高度的哪裡（用最後兩點的速度往下推，沒有空氣阻力所以是準的） */
function freeLanding(shot: ShotResult, y: number): number {
    const n = shot.points.length;
    if (n < 4) return shot.impact?.x ?? 0;
    const [a, b] = [shot.points[n - 3], shot.points[n - 2]];
    const step = 1 / 120;
    const [vx, vy] = [(b.x - a.x) / step, (b.y - a.y) / step];
    const drop = Math.max(0, y - b.y);
    const t = (-vy + Math.sqrt(vy * vy + 2 * 700 * drop)) / 700;
    return b.x + vx * Math.max(0, t);
}

/** 找一組會落在 x 的打法。開場示範和「故意打歪」的那發用 */
export function shotToward(core: ArtilleryCore, side: Side, x: number, angles = [52, 58, 64, 70, 46]): { angle: number; power: number } {
    let best = { angle: 52, power: 65, miss: Infinity };
    for (const angle of angles) {
        for (let power = 25; power <= 99; power += 0.5) {
            const shot = core.simulate(side, angle, power, false);
            if (!shot.impact) continue;
            const miss = Math.abs(shot.impact.x - x);
            if (miss < best.miss) best = { angle, power, miss };
        }
        if (best.miss < 8) break;
    }
    return { angle: best.angle, power: best.power };
}

export function apexOf(points: Vec2[]): Vec2 {
    return points.reduce((top, p) => (p.y < top.y ? p : top), points[0]);
}
