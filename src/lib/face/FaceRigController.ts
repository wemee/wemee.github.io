/**
 * 神諭石像臉 — 動畫引擎(狀態層)
 *
 * 持有情緒補間的狀態,每幀吐出一份 FaceParams;畫成石像浮雕還是線稿由呼叫的人決定。
 * 眨眼、視線、說話的嘴型、忍笑的抖動都是疊在補間結果「之上」的,不會污染補間的基準。
 */

import { EMOTION_PRESETS, POKE_REACTIONS, type AnyEmotion, type FaceParams } from './emotions';
import { clamp, easeInOutCubic, lerpParams } from './geometry';

const TRANSITION_MS = 420;
const BLINK_MS = 150;

export interface FaceRigOptions {
  /** 不眨眼、不抖、視線直接到位;表情照樣會變 */
  reducedMotion?: boolean;
  random?: () => number;
}

export class FaceRigController {
  reducedMotion: boolean;
  /** 沒有別的事情時的臉 */
  base: AnyEmotion = 'neutral';

  private random: () => number;
  private current: FaceParams;
  private from: FaceParams;
  private to: FaceParams;
  private transMs = TRANSITION_MS;
  private transElapsed = TRANSITION_MS;
  private shown: AnyEmotion = 'neutral';
  private passing: AnyEmotion | null = null;
  private passingLeft = 0;

  private clock = 0;
  private nextBlinkIn: number;
  private blinkElapsed = BLINK_MS;

  private targetX = 0;
  private targetY = 0;
  private gazeX = 0;
  private gazeY = 0;
  private gazeRate = 9;
  private darting = 0;
  private dartX = 0;
  private dartY = 0;

  private shakeLeft = 0;

  constructor(options: FaceRigOptions = {}) {
    this.reducedMotion = options.reducedMotion ?? false;
    this.random = options.random ?? Math.random;
    this.current = { ...EMOTION_PRESETS.neutral };
    this.from = this.current;
    this.to = this.current;
    this.nextBlinkIn = this.blinkGap();
  }

  /** 現在畫面上的(或正要變成的)表情 */
  get mood(): AnyEmotion {
    return this.shown;
  }

  /** 換表情。給 holdMs 就只維持那麼久,之後回到 base;不給就一直維持 */
  feel(emotion: AnyEmotion, holdMs = Infinity, transMs = TRANSITION_MS): void {
    this.passing = emotion;
    this.passingLeft = holdMs;
    this.go(emotion, transMs);
  }

  /** 回到平常的臉 */
  rest(transMs = 700): void {
    this.passing = null;
    this.go(this.base, transMs);
  }

  /** 不經過補間,直接是這張臉(開場用) */
  snap(emotion: AnyEmotion): void {
    this.passing = emotion;
    this.passingLeft = Infinity;
    this.shown = emotion;
    this.current = this.from = this.to = { ...EMOTION_PRESETS[emotion] };
    this.transElapsed = this.transMs;
  }

  /** 看向 x、y(各 -1..1,y 往下為正)。rate 越大轉得越快 */
  look(x: number, y: number, rate = 9): void {
    this.targetX = clamp(x, -1, 1);
    this.targetY = clamp(y, -1, 1);
    this.gazeRate = rate;
  }

  blink(): void {
    if (!this.reducedMotion && this.blinkElapsed >= BLINK_MS) this.blinkElapsed = 0;
  }

  /** 戳一下 → 隨機驚/怒 */
  poke(holdMs = 1300): AnyEmotion {
    const reaction = POKE_REACTIONS[Math.floor(this.random() * POKE_REACTIONS.length)];
    this.feel(reaction, holdMs, 160);
    return reaction;
  }

  /** 忍笑、發抖 */
  tremble(ms: number): void {
    if (!this.reducedMotion) this.shakeLeft = ms;
  }

  /** 每幀更新,dt 為毫秒,回傳這一幀要畫的臉 */
  tick(dt: number): FaceParams {
    this.clock += dt;

    if (this.passing && (this.passingLeft -= dt) <= 0) this.rest();
    if (!this.passing && this.shown !== this.base) this.go(this.base, 700);

    this.transElapsed = Math.min(this.transElapsed + dt, this.transMs);
    this.current = lerpParams(this.from, this.to, easeInOutCubic(this.transElapsed / this.transMs));

    if (this.blinkElapsed < BLINK_MS) this.blinkElapsed += dt;
    else if ((this.nextBlinkIn -= dt) <= 0) {
      this.nextBlinkIn = this.blinkGap();
      this.blink();
    }

    // 真的眼睛不會平滑地停在一點上,會一小步一小步跳
    if ((this.darting -= dt) <= 0) {
      this.darting = 500 + this.random() * 1600;
      this.dartX = (this.random() - 0.5) * 0.16;
      this.dartY = (this.random() - 0.5) * 0.1;
    }
    const follow = this.reducedMotion ? 1 : 1 - Math.exp((-this.gazeRate * dt) / 1000);
    this.gazeX += (this.targetX + (this.reducedMotion ? 0 : this.dartX) - this.gazeX) * follow;
    this.gazeY += (this.targetY + (this.reducedMotion ? 0 : this.dartY) - this.gazeY) * follow;

    this.shakeLeft = Math.max(this.shakeLeft - dt, 0);
    return this.compose();
  }

  // ── 疊加層 ──────────────────────────────────────────────

  private compose(): FaceParams {
    const p = this.current;
    const shake = Math.min(this.shakeLeft / 300, 1);
    const jitter = shake * Math.sin(this.clock * 0.055);
    return {
      ...p,
      eyeOpenness: p.eyeOpenness * this.blinkFactor(),
      gazeX: clamp(this.gazeX, -1, 1),
      gazeY: clamp(this.gazeY, -1, 1),
      mouthOpen: this.speakingMouth(p.mouthOpen) + shake * 0.05 * (1 + jitter),
      mouthCurve: p.mouthCurve + jitter * 0.1,
      browRaise: p.browRaise + jitter * 0.09,
    };
  }

  /** 眨眼倍率:1=全開,0=閉 */
  private blinkFactor(): number {
    if (this.blinkElapsed >= BLINK_MS) return 1;
    return 1 - Math.sin((this.blinkElapsed / BLINK_MS) * Math.PI);
  }

  private speakingMouth(base: number): number {
    if (this.shown !== 'speaking' || this.reducedMotion) return base;
    return 0.12 + Math.abs(Math.sin(this.clock * 0.012)) * 0.5;
  }

  private go(emotion: AnyEmotion, transMs: number): void {
    if (emotion === this.shown) return;
    this.shown = emotion;
    this.from = this.current;
    this.to = EMOTION_PRESETS[emotion];
    this.transMs = transMs;
    this.transElapsed = 0;
  }

  private blinkGap(): number {
    return 2600 + this.random() * 3400;
  }
}
