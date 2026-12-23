/**
 * 讀彈道的小工具：差多少、落在哪、該往哪改。純函式。
 */
import { ArtilleryCore } from './ArtilleryCore';
import { AIM, METRES_PER_UNIT, PHYSICS } from './config';
import type { ShotOutcome, ShotResult, Side, Vec2 } from './types';

export const metres = (units: number) => Math.round(Math.abs(units) * METRES_PER_UNIT);

/** 要改多少才打得到：仰角加幾度、力道加多少（負的是減） */
export interface Fix {
    up: number;
    more: number;
}

export interface Reading {
    /** 沿著開砲方向的誤差（單位），負的是打不夠遠；飛出場外是 null */
    error: number | null;
    /** 刻在紙上的話 */
    label: string;
    /** 尺和量角扇上的短版 */
    short: string;
    /** 被山擋下來了。這時候離對手幾公尺沒有意義，要說的是往哪改 */
    blocked: boolean;
    /** 沒打到的時候才有 */
    fix: Fix | null;
}

/** 這一發差在哪。目標用開火當下的位置，不是被震退之後的 */
export function readShot(core: ArtilleryCore, shot: ShotOutcome): Reading {
    const target: Side = shot.shooter === 'player' ? 'enemy' : 'player';
    const facing = core.facingOf(shot.shooter);
    const say = (error: number | null, label: string, short: string, fix: Fix | null = null, blocked = false): Reading => ({ error, label, short, fix, blocked });
    if (!shot.impact) return say(null, '飛出去了', '飛走');

    const from = shot.knockback[target].from;
    const error = (shot.impact.x - from.x) * facing;
    if (shot.hitTurret === target) return say(error, `正中，傷 ${shot.damage[target]}`, '中');
    if (shot.damage[shot.shooter] > 0) return say(error, '打到自己', '自己');

    const gap = metres(error);
    const side = error < 0 ? '近' : '遠';
    if (shot.damage[target] > 0) {
        const where = gap === 0 ? '擦到' : `${side}了 ${gap} 公尺`;
        return say(error, `${where}，傷 ${shot.damage[target]}`, `${side} ${gap}`);
    }

    const { seaY } = core.getState();
    const wet = seaY !== null && shot.impact.y >= seaY - 1;
    const stopped = error < 0 && freeLanding(shot, from.y) * facing - shot.impact.x * facing > 80;
    // 對手打偏了不用替牠想辦法
    if (shot.shooter === 'enemy') return stopped ? say(error, '撞山', '撞山', null, true) : say(error, `${wet ? '落海，' : ''}${side}了 ${gap} 公尺`, `${side} ${gap}`);

    const fix = fixFor(core, shot.shooter, shot.angle, shot.power);
    // 停在山頂上也算被山擋住：這個角度再大力就飛過頭，只報「近了幾公尺」會讓人一直白打
    if (stopped || (error < 0 && fix && fix.up > 0)) {
        return say(error, `${wet ? '落海' : whereOn(core, shot)}，${fix ? wayOut(fix) : '要高一點'}`, '撞山', fix, true);
    }
    return say(error, `${wet ? '落海，' : ''}${side}了 ${gap} 公尺`, `${side} ${gap}`, fix);
}

/** 註記刻在要動的那把尺上：近了遠了改力道，撞山改仰角 */
export function rulerNotes({ short, blocked, fix }: Pick<Reading, 'short' | 'blocked' | 'fix'>): { angle: string; power: string } {
    const angle = !fix || fix.up === 0 ? '' : fix.up > 0 ? '要高' : '要低';
    return { angle, power: !blocked ? short : fix && fix.more > 6 ? '要大力' : angle ? '' : short };
}

/** 一點點、一點、很多。數字留給玩家自己抓，但差多少要老實說 */
const amount = (n: number, little: number, some: number) => (n <= little ? '一點點' : n <= some ? '一點' : '很多');

function wayOut({ up, more }: Fix): string {
    if (up > 0) return more > 6 ? '要更高、更大力' : `要高${amount(up, 3, 9)}`;
    if (up < 0) return '要低一點';
    return `要大力${amount(more, 4, 12)}`;
}

/** 撞在哪：砲台到最高的稜線之間，分三段 */
function whereOn(core: ArtilleryCore, shot: ShotOutcome): string {
    const { player, enemy } = core.getState().turrets;
    const base = Math.max(player.y, enemy.y);
    let ridge = base;
    for (let x = player.x; x <= enemy.x; x += 6) ridge = Math.min(ridge, core.groundAt(x));
    const height = (base - shot.impact!.y) / Math.max(1, base - ridge);
    const travelled = Math.abs(shot.impact!.x - shot.points[0].x) / (enemy.x - player.x);
    return height > 0.8 ? '卡在山頂' : height > 0.32 ? '撞在山腰' : travelled > 0.34 ? '掉進山溝' : '撞在山腳';
}

/**
 * 這組數字要怎麼改才打得到。先看同一個仰角行不行，不行才換仰角。
 * 用的是跟開火同一支 simulate，所以提示說的一定做得到。
 */
export function fixFor(core: ArtilleryCore, side: Side, angle: number, power: number): Fix | null {
    const here = powerFor(core, side, angle);
    if (here !== null) return { up: 0, more: here - power };
    // 太低會撞山，太高又飛不到對面，所以兩邊都要找，近的優先
    for (let step = 2; step < AIM.maxAngle; step += 2) {
        for (const up of [step, -step]) {
            if (angle + up > 80 || angle + up < 20) continue;
            const found = powerFor(core, side, angle + up);
            if (found !== null) return { up, more: found - power };
        }
    }
    return null;
}

/**
 * 這個仰角要多大力才打得到對手；怎麼調都打不到就是 null。
 * 同一個仰角，力道越大落點一定越遠，所以對半找就好。
 */
export function powerFor(core: ArtilleryCore, side: Side, angle: number): number | null {
    const target: Side = side === 'player' ? 'enemy' : 'player';
    const center = core.centerOf(target);
    const facing = core.facingOf(side);
    const fly = (power: number) => core.simulate(side, angle, power, false);
    const hurts = (power: number) => {
        const shot = fly(power);
        return !!shot.impact && ArtilleryCore.damageAt(shot.impact, center, shot.hitTurret === target) > 0;
    };
    let [low, high] = [0, AIM.maxPower as number];
    while (high - low > 0.25) {
        const middle = (low + high) / 2;
        const { impact, hitTurret } = fly(middle);
        if (!impact || hitTurret === target || (impact.x - center.x) * facing >= 0) high = middle;
        else low = middle;
    }
    // 剛好擦過山頂的那一絲縫隙不算數：手一抖不是撞山就是太遠，這種時候該換仰角
    const room = [-3, -2, -1, 0, 1, 2, 3].filter((d) => high + d <= AIM.maxPower && hurts(high + d)).length;
    return room >= 5 ? high : null;
}

/** 如果沒有山擋著，會落在 y 這個高度的哪裡（用最後兩點的速度往下推，沒有空氣阻力所以是準的） */
function freeLanding(shot: ShotResult, y: number): number {
    const n = shot.points.length;
    if (n < 4) return shot.impact?.x ?? 0;
    const [a, b] = [shot.points[n - 3], shot.points[n - 2]];
    const step = PHYSICS.dt * PHYSICS.recordEvery;
    const [vx, vy] = [(b.x - a.x) / step, (b.y - a.y) / step];
    const drop = Math.max(0, y - b.y);
    const t = (-vy + Math.sqrt(vy * vy + 2 * PHYSICS.gravity * drop)) / PHYSICS.gravity;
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
