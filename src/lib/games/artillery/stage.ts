/**
 * 關卡：第幾關遇到誰、在哪座山、血多厚、多準。純函式，方便單獨驗證難度不會失控。
 */

import { AI, STAGE } from './config';
import type { FoeId } from './foes';
import type { TerrainKind } from './terrain';

/** 六種對手配七座山，要 42 關才會重複同一組 */
const FOE_ORDER: FoeId[] = ['goat', 'monkey', 'magpie', 'pangolin', 'mynah', 'bear'];
const PLACE_ORDER: TerrainKind[] = ['tea', 'badland', 'peak', 'coast', 'canyon', 'bamboo', 'valley'];

export interface StagePlan {
    stage: number;
    foe: FoeId;
    place: TerrainKind;
}

const levelOf = (stage: number) => Math.max(1, Math.floor(stage));

export function planStage(stage: number): StagePlan {
    const level = levelOf(stage);
    return {
        stage: level,
        foe: FOE_ORDER[(level - 1) % FOE_ORDER.length],
        place: PLACE_ORDER[(level - 1) % PLACE_ORDER.length],
    };
}

/** 第 n 關的敵方血量 */
export function enemyHpForStage(stage: number): number {
    return Math.floor(STAGE.baseEnemyHp * Math.pow(STAGE.enemyHpGrowth, levelOf(stage) - 1));
}

/** 第 n 關的 AI 瞄準誤差。每關略減，但有下限，不會變成神射手 */
export function aiSigmaForStage(stage: number): { angleSigma: number; powerSigma: number } {
    const decay = Math.pow(STAGE.sigmaDecay, levelOf(stage) - 1);
    return {
        angleSigma: Math.max(AI.angleSigma * decay, STAGE.minAngleSigma),
        powerSigma: Math.max(AI.powerSigma * decay, STAGE.minPowerSigma),
    };
}
