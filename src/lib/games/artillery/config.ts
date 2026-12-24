/**
 * 《彈道對決》數值設定
 * 所有可調參數集中在此，Core / Renderer / Agent 共用。
 */

/** 邏輯畫布尺寸（與實際像素解耦，靠 DPR 縮放） */
export const FIELD = {
    width: 960,
    height: 540,
    /** 左右各留多寬給打過頭的砲彈落地；超過才算飛不見 */
    margin: 260,
} as const;

/** 畫面上寫的「公尺」。直接命中約 9 公尺內、爆炸波及 55 公尺 */
export const METRES_PER_UNIT = 0.5;

/** 爆炸聲傳得多快（單位／秒）。照 340 公尺／秒算，隔著整座山要一秒多才聽得到 */
export const SPEED_OF_SOUND = 340 / METRES_PER_UNIT;

export const PHYSICS = {
    /** 重力加速度 px/s² */
    gravity: 700,
    /** 力道 0 對應的初速 px/s */
    minSpeed: 120,
    /** 力道 100 對應的初速 px/s */
    maxSpeed: 1050,
    /** 積分步長（秒）。夠小才不會穿過細長山脊 */
    dt: 1 / 240,
    /** 每幾個積分步記錄一個彈道點 */
    recordEvery: 2,
    /** 單發最長飛行時間（秒），超過視為 truncated */
    maxFlightTime: 12,
} as const;

/**
 * 力道上限的保證：
 * - 垂直拋射高度 v²/(2g) = 1050²/1400 ≈ 787 > 畫布高 540 → 再高的山也翻得過
 * - 45° 射程 v²/g = 1050²/700 = 1575 > 畫布寬 960 → 一定打得到對面
 */

export const TURRET = {
    /** 命中判定半徑 */
    radius: 18,
    /** 車體中心距地面高度 */
    centerOffset: 13,
    /** 砲管旋轉軸距地面高度 */
    pivotOffset: 17,
    /** 砲管長度（也是砲彈出膛位置） */
    barrelLength: 30,
    hullWidth: 46,
    hullHeight: 18,
} as const;

export const COMBAT = {
    maxHp: 100,
    /** 直接命中車體傷害 */
    directDamage: 45,
    /** 爆炸中心最大傷害 */
    blastMax: 38,
    /** 爆炸波及半徑，超過此距離無傷害 */
    blastRadius: 110,
    /** 每點傷害把砲台往外震退幾 px */
    knockbackPerDamage: 0.8,
    /**
     * 單次震退上限。刻意壓在爆炸半徑的三分之一以內：
     * 位移夠大到讓原本的解開始失準，但不至於一發就要重新試炮。
     */
    knockbackMax: 36,
} as const;

export const AIM = {
    minAngle: 0,
    maxAngle: 90,
    minPower: 0,
    maxPower: 100,
} as const;

export const TERRAIN = {
    /** 高度取樣點數（midpoint displacement 需 2^k+1） */
    points: 513,
    /** 粗糙度：每次細分的振幅衰減率，越高越崎嶇 */
    roughness: 0.54,
    /** 地表最高處（畫布高度比例，越小越高） */
    minYRatio: 0.34,
    /** 地表最低處 */
    maxYRatio: 0.9,
    /** 砲台平台半寬 */
    padHalfWidth: 36,
    /** 平台邊緣融合寬度，避免出現直角斷崖 */
    padBlend: 48,
    /** 兩門砲台的基準位置（畫布寬比例） */
    playerXRatio: 0.11,
    enemyXRatio: 0.89,
    /** 每局位置隨機抖動幅度 */
    xJitterRatio: 0.035,
    /** 砲台被震退後距離畫面左右緣至少要留的空間 */
    edgeMargin: 46,
    /** 兩座砲台之間的最小距離，避免一路被推到擠在一起 */
    minSeparation: 260,
} as const;

/**
 * 關卡成長曲線。
 *
 * 難度主要靠對手變準，血量只放緩緩的 5%：第 1 關牠要 10 發左右才打得倒你，
 * 第 10 關剩 7 發。血量走太快的話很快就會「算術上打不完」。
 * 數字由 balance.sim.test.ts 的模擬守著。
 */
export const STAGE = {
    /** 第一關的敵方血量 */
    baseEnemyHp: 100,
    /** 每過一關敵方血量的倍率 */
    enemyHpGrowth: 1.05,
    /** 每過一關 AI 誤差的衰減率（越小越快變準） */
    sigmaDecay: 0.955,
    /** 誤差下限，避免後期 AI 變成百發百中 */
    minAngleSigma: 2.6,
    minPowerSigma: 5.6,
} as const;

/** AI 瞄準誤差（第一關的起始值，之後每關遞減） */
export const AI = {
    angleSigma: 4,
    powerSigma: 8.6,
    /** 粗掃描步長 */
    coarseAngleStep: 5,
    coarsePowerStep: 5,
    /** 細掃描範圍與步長 */
    refineSpan: 4,
    refineStep: 1,
    /** 45 度附近、隔著一整個戰場時，力道每多 1 落點遠多少單位（約 10 公尺） */
    unitsPerPower: 19.5,
    /** 挑解的時候，力道少這麼多還不會撞山才算穩 */
    clearance: 6,
} as const;
