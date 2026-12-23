/**
 * 對手的個性。六種動物用的是同一套「先找到正解、再加誤差」，差別只在誤差怎麼來，
 * 所以打幾發就看得出規律：猴子一發比一發遠、藍鵲越打越準、八哥抄你的。
 * 每種倍率都用 balance.sim.test.ts 的模擬校正過，換個性不等於換難度。
 */

export type FoeId = 'goat' | 'monkey' | 'magpie' | 'pangolin' | 'mynah' | 'bear';

export interface AimContext {
    /** 正解：照這樣打就會直接命中 */
    ideal: { angle: number; power: number };
    /** 這一關的基準誤差 */
    angleSigma: number;
    powerSigma: number;
    /** 這是牠這一關的第幾發，從 0 算 */
    shot: number;
    /** 牠到目前為止中彈幾次 */
    hurt: number;
    /** 玩家上一發偏了多少，換算成力道（正＝打太遠）；玩家還沒打或飛出場外就是 null */
    playerError: number | null;
    gauss(): number;
}

export interface Foe {
    id: FoeId;
    name: string;
    /** 旗子上那個字 */
    mark: string;
    /** 一句話說牠怎麼打 */
    habit: string;
    /** 瞄準時偏好的仰角；同樣打得到就選最接近的 */
    prefersAngle: number;
    aim(c: AimContext): { angle: number; power: number };
}

export const FOES: Record<FoeId, Foe> = {
    goat: {
        id: 'goat',
        name: '老花羊',
        mark: '羊',
        habit: '角度很準，力道用猜的',
        prefersAngle: 50,
        aim: (c) => ({
            angle: c.ideal.angle + c.gauss() * c.angleSigma * 0.3,
            power: c.ideal.power + c.gauss() * c.powerSigma * 1.05,
        }),
    },
    monkey: {
        id: 'monkey',
        name: '急性子獼猴',
        mark: '猴',
        habit: '每一發都比上一發大力',
        prefersAngle: 45,
        aim(c) {
            const step = c.shot % 5;
            return {
                angle: c.ideal.angle + c.gauss() * c.angleSigma * 0.4,
                power: c.ideal.power + (-1.18 + step * 0.55 + c.gauss() * 0.2) * c.powerSigma,
            };
        },
    },
    magpie: {
        id: 'magpie',
        name: '記仇藍鵲',
        mark: '鵲',
        habit: '越打越準，越痛越準',
        prefersAngle: 55,
        aim(c) {
            const grudge = 0.86 ** c.shot * 0.86 ** c.hurt;
            const k = Math.max(1.75 * grudge, 0.56);
            return {
                angle: c.ideal.angle + c.gauss() * c.angleSigma * k,
                power: c.ideal.power + c.gauss() * c.powerSigma * k,
            };
        },
    },
    pangolin: {
        id: 'pangolin',
        name: '膽小穿山甲',
        mark: '甲',
        habit: '只敢躲著高高丟',
        prefersAngle: 72,
        aim: (c) => ({
            angle: c.ideal.angle + c.gauss() * c.angleSigma * 0.55,
            power: c.ideal.power + c.gauss() * c.powerSigma * 0.9,
        }),
    },
    mynah: {
        id: 'mynah',
        name: '學人精八哥',
        mark: '哥',
        habit: '你偏多少，牠就偏多少',
        prefersAngle: 50,
        aim(c) {
            const copied = c.playerError === null ? c.gauss() * c.powerSigma : Math.max(-22, Math.min(22, c.playerError));
            return {
                angle: c.ideal.angle + c.gauss() * c.angleSigma * 0.35,
                power: c.ideal.power + copied + c.gauss() * c.powerSigma * 0.55,
            };
        },
    },
    bear: {
        id: 'bear',
        name: '黑熊',
        mark: '熊',
        habit: '沒有毛病，就是準',
        prefersAngle: 50,
        aim: (c) => ({
            angle: c.ideal.angle + c.gauss() * c.angleSigma * 0.85,
            power: c.ideal.power + c.gauss() * c.powerSigma * 0.84,
        }),
    },
};
