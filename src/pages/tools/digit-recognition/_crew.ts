/**
 * 蹲在黑板上緣的十個數字。骨架是單位方框裡的折線，拉高時線不會變細，像橡皮筋。
 * 純繪圖與彈簧，不碰 DOM（可以用 render-canvas 直接輸出 PNG 來看）。
 */
import { createSpring, clamp, lerp } from '@/lib/kit';
import type { Stroke } from '@/lib/digits/ink';
import { polylines } from '@/lib/digits/path';

export const INK = '#1c1a2b';
export const YELLOW = '#ffc61a';
type Ctx = CanvasRenderingContext2D;

const BONES: Stroke[][] = [
  'M50 0C16 0 0 20 0 50C0 80 16 100 50 100C84 100 100 80 100 50C100 20 84 0 50 0',
  'M10 24C28 20 42 12 54 0L54 100M12 100L96 100',
  'M2 24C6 8 24 0 50 0C80 0 98 12 98 31C98 54 46 70 2 100L100 100',
  'M4 15C14 5 30 0 48 0C76 0 92 10 92 25C92 41 76 48 44 48C80 48 100 58 100 75C100 92 78 100 50 100C28 100 10 95 0 83',
  'M70 100L70 0L0 72L104 72',
  'M92 0L14 0L8 46C20 38 36 35 52 35C82 35 100 47 100 67C100 88 78 100 48 100C26 100 10 95 0 84',
  'M88 10C78 3 66 0 54 0C18 0 0 28 0 62C0 87 20 100 50 100C80 100 100 88 100 69C100 50 80 41 52 41C32 41 14 45 2 54',
  'M0 0L100 0C72 32 46 64 38 100',
  'M50 0C22 0 8 10 8 24C8 39 26 46 50 46C74 46 92 39 92 24C92 10 78 0 50 0M50 46C20 46 0 56 0 73C0 90 20 100 50 100C80 100 100 90 100 73C100 56 80 46 50 46',
  'M12 90C22 97 34 100 46 100C82 100 100 72 100 38C100 13 80 0 50 0C20 0 0 12 0 31C0 50 20 59 48 59C68 59 86 55 98 46',
].map((path) => polylines(path));

/** 眼睛在骨架上的哪裡（單位方框），兩眼中心 */
const EYES: [number, number][] = [
  [50, 0], [54, 4], [50, 0], [48, 0], [70, 4], [52, 0], [54, 0], [54, 0], [50, 0], [50, 0],
];

export interface Member {
  digit: number;
  /** 0–1，網路給它的機率 */
  odds: number;
  height: ReturnType<typeof createSpring>;
  lean: ReturnType<typeof createSpring>;
  /** 0 黑、1 黃 */
  glow: number;
  /** 眼皮：0 閉、1 全開 */
  lids: number;
  blink: number;
  hop: number;
  hopSpeed: number;
  /** 求你補一筆時伸出來的手，0 收著、1 伸到 */
  reach: number;
  /** 生氣（那是我！）或丟臉，秒數倒數 */
  mad: number;
  shame: number;
}

export const createCrew = (): Member[] =>
  BONES.map((_, digit) => ({
    digit,
    odds: 0,
    height: createSpring({ value: 0, hz: 3.4, damping: 0.42 }),
    lean: createSpring({ value: 0, hz: 2.6, damping: 0.4 }),
    glow: 0,
    lids: 1,
    blink: 1 + digit * 0.7,
    hop: 0,
    hopSpeed: 0,
    reach: 0,
    mad: 0,
    shame: 0,
  }));

export interface Stand {
  /** 黑板上緣，數字的腳踩在這裡 */
  floor: number;
  left: number;
  /** 一個數字分到多寬 */
  slot: number;
  /** 手機一格很窄，數字要胖一點才看得到眼睛 */
  fat: number;
  /** 沒人理時多高、最高多高 */
  squat: number;
  tall: number;
}

export const centerOf = (stand: Stand, digit: number) => stand.left + stand.slot * (digit + 0.5);
export const heightOf = (stand: Stand, m: Member) => Math.max(stand.squat * 0.4, lerp(stand.squat, stand.tall, m.height.value));

/** 機率 → 拉多高。開 0.6 次方：一成的把握也看得出在蠢動 */
export const stretch = (odds: number) => odds ** 0.6;

export function drawMember(ctx: Ctx, m: Member, stand: Stand, gaze: { x: number; y: number }) {
  const { slot } = stand;
  const line = slot * 0.215 * stand.fat;
  const width = slot * 0.62 * stand.fat - line;
  const h = heightOf(stand, m) - line;
  const cx = centerOf(stand, m.digit);
  const foot = stand.floor - line / 2 - m.hop;
  const lean = m.lean.value * slot;
  // 上半身歪得比腳多
  const at = (x: number, y: number): [number, number] => [cx + (x / 100 - 0.5) * width + lean * (1 - y / 100) ** 1.4, foot - h * (1 - y / 100)];

  const trace = () => {
    ctx.beginPath();
    for (const bone of BONES[m.digit]) for (let i = 0; i < bone.length; i += 2) ctx[i ? 'lineTo' : 'moveTo'](...at(bone[i], bone[i + 1]));
    ctx.stroke();
  };
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = line;
  trace();
  if (m.glow > 0.02) {
    // 從骨頭裡面黃出來。用透明度漸變的話，一路上都是咖啡色
    ctx.strokeStyle = YELLOW;
    ctx.lineWidth = line * 0.74 * m.glow;
    trace();
  }

  const r = line * 0.46;
  const [ex, ey] = at(...EYES[m.digit]);
  const open = clamp(m.lids, 0, 1);
  for (const side of [-1, 1]) {
    const x = ex + side * r * 1.02;
    const y = ey + r * 0.12;
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = r * 0.34;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
    ctx.save();
    ctx.clip();
    const d = Math.hypot(gaze.x - x, gaze.y - y) || 1;
    const far = Math.min(1, d / (r * 6)) * r * 0.46;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x + ((gaze.x - x) / d) * far, y + ((gaze.y - y) / d) * far, r * 0.52, 0, Math.PI * 2);
    ctx.fill();
    // 眼皮用身體的顏色從上面蓋下來
    if (open < 0.98) {
      ctx.fillStyle = m.glow > 0.5 ? YELLOW : INK;
      ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4 * (1 - open));
      if (m.glow > 0.5) {
        ctx.fillStyle = INK;
        ctx.fillRect(x - r * 1.2, y - r * 1.2 + r * 2.4 * (1 - open), r * 2.4, r * 0.22);
      }
    }
    ctx.restore();
  }
}
