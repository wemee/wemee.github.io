/**
 * 《彈道對決》AI 對手 — 規則式，不需要模型。
 *
 * 做法是「用同一套物理去試打」：對 (角度, 力道) 做粗掃描再局部細掃描，
 * 直接呼叫 Core.simulate 評分，所以翻山、自傷這些狀況會自動被考慮進去，
 * 不需要另外寫閉式解（閉式解也跟離散積分的實際彈道對不齊）。
 *
 * 找到正解之後才加誤差。誤差長什麼樣子就是對手的個性（games/artillery/foes.ts）；
 * 沒指定個性就是固定標準差的高斯誤差。
 */

import { AlgorithmAgent, type PredictionResult } from '@/lib/ai/core/Agent';
import { ArtilleryCore } from '@/lib/games/artillery/ArtilleryCore';
import { AI, AIM, COMBAT } from '@/lib/games/artillery/config';
import type { AimContext, Foe } from '@/lib/games/artillery/foes';
import { clamp, gaussian, mulberry32, type Rng } from '@/lib/games/artillery/random';
import type { ArtilleryState, Side } from '@/lib/games/artillery/types';

export interface ArtilleryPlan {
    angle: number;
    power: number;
}

export interface ArtilleryAgentConfig {
    /** 前向模型：AI 用它反覆試打來找解 */
    core: ArtilleryCore;
    /** 注入亂數來源，測試可釘住種子 */
    rng?: Rng;
    angleSigma?: number;
    powerSigma?: number;
    /** 個性。不給就是最單純的高斯誤差 */
    foe?: Foe;
}

interface Candidate {
    angle: number;
    power: number;
    score: number;
}

export class ArtilleryAgent extends AlgorithmAgent<ArtilleryState, ArtilleryPlan> {
    private readonly core: ArtilleryCore;
    private readonly rng: Rng;
    private readonly angleSigma: number;
    private readonly powerSigma: number;
    private readonly foe?: Foe;
    private shots = 0;
    private hurt = 0;
    private solved: { key: string; best: Candidate } | null = null;

    constructor(config: ArtilleryAgentConfig) {
        super();
        this.core = config.core;
        this.rng = config.rng ?? mulberry32(Math.floor(Math.random() * 0xffffffff));
        this.angleSigma = config.angleSigma ?? AI.angleSigma;
        this.powerSigma = config.powerSigma ?? AI.powerSigma;
        this.foe = config.foe;
    }

    async predict(state: ArtilleryState): Promise<PredictionResult<ArtilleryPlan>> {
        const best = this.solve();
        const gauss = () => gaussian(this.rng);

        const last = state.lastShot;
        const playerShot = last?.shooter === 'player' ? last : null;
        if (playerShot && playerShot.damage.enemy > 0) this.hurt++;

        const context: AimContext = {
            ideal: { angle: best.angle, power: best.power },
            angleSigma: this.angleSigma,
            powerSigma: this.powerSigma,
            shot: this.shots++,
            hurt: this.hurt,
            playerError: playerShot?.impact
                ? (playerShot.impact.x - playerShot.knockback.enemy.from.x) / AI.unitsPerPower
                : null,
            gauss,
        };
        const aimed = this.foe
            ? this.foe.aim(context)
            : { angle: best.angle + gauss() * this.angleSigma, power: best.power + gauss() * this.powerSigma };

        return {
            action: {
                angle: clamp(aimed.angle, AIM.minAngle, AIM.maxAngle),
                power: clamp(aimed.power, 5, AIM.maxPower),
            },
            confidence: best.score === Infinity ? 0 : 1 / (1 + best.score / COMBAT.blastRadius),
            info: { idealAngle: best.angle, idealPower: best.power, idealScore: best.score },
        };
    }

    /** 不加誤差的正解。兩邊都沒被震開的話，上一次的答案還是對的 */
    private solve(): Candidate {
        const key = `${this.core.centerOf('enemy').x}:${this.core.centerOf('player').x}`;
        if (this.solved?.key !== key) this.solved = { key, best: this.search() };
        return this.solved.best;
    }

    private search(): Candidate {
        const coarse = this.scan(
            { from: AIM.minAngle + 10, to: AIM.maxAngle - 5, step: AI.coarseAngleStep },
            { from: 15, to: AIM.maxPower, step: AI.coarsePowerStep }
        );
        const around = (center: number) => ({
            from: center - AI.refineSpan,
            to: center + AI.refineSpan,
            step: AI.refineStep,
        });
        return this.scan(around(coarse.angle), around(coarse.power), coarse);
    }

    private scan(
        angleRange: { from: number; to: number; step: number },
        powerRange: { from: number; to: number; step: number },
        seedBest?: Candidate
    ): Candidate {
        let best: Candidate = seedBest ?? { angle: 45, power: 60, score: Infinity };

        const angleFrom = clamp(angleRange.from, AIM.minAngle, AIM.maxAngle);
        const angleTo = clamp(angleRange.to, AIM.minAngle, AIM.maxAngle);
        const powerFrom = clamp(powerRange.from, 5, AIM.maxPower);
        const powerTo = clamp(powerRange.to, 5, AIM.maxPower);

        for (let angle = angleFrom; angle <= angleTo; angle += angleRange.step) {
            for (let power = powerFrom; power <= powerTo; power += powerRange.step) {
                const score = this.evaluate('enemy', 'player', angle, power);
                if (score < best.score) {
                    best = { angle, power, score };
                }
            }
        }

        return best;
    }

    /**
     * 評分：落點離目標越近越好，會炸到自己的解要被推開。
     * 差不多近的時候選牠習慣的仰角，不然每次都會挑到貼地平射的那一組。
     */
    private evaluate(shooter: Side, target: Side, angle: number, power: number): number {
        const shot = this.core.simulate(shooter, angle, power, false);
        if (!shot.impact) return Infinity;

        const habit = Math.abs(angle - (this.foe?.prefersAngle ?? 50)) * 0.4;
        const targetCenter = this.core.centerOf(target);
        if (shot.hitTurret === target) {
            // 貼著山頂飛過去的解一抖就撞山，寧可丟高一點
            const weak = this.core.simulate(shooter, angle, power - AI.clearance, false);
            const grazes = !weak.impact || Math.abs(weak.impact.x - targetCenter.x) > AI.clearance * AI.unitsPerPower * 1.7;
            return habit + (grazes ? 30 : 0);
        }

        const distance = Math.hypot(shot.impact.x - targetCenter.x, shot.impact.y - targetCenter.y);

        const selfDamage = ArtilleryCore.damageAt(
            shot.impact,
            this.core.centerOf(shooter),
            shot.hitTurret === shooter
        );

        return distance + habit + selfDamage * 5;
    }
}
