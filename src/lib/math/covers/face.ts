import { reducedMotion } from '@/lib/kit';
import { createPaper, light, type Grip } from '../paper';
import { START, drawLook, formula, gripOf, mood, pull, type Look, type Part } from './faceCurves';

const NAMES: Record<Part, string> = { mouth: '嘴角', brow: '眉毛', eye: '眼鏡', hair: '頭髮' };

/** 沒人碰的時候，臉自己變。每段幾秒，四個係數一起往下一張走 */
const FACES: Look[] = [
  START,
  { a: -0.27, m: -0.45, r: 1.35, h: 0.7, k: 3.4 },
  { a: 0.3, m: 0.5, r: 0.8, h: 2, k: 1.8 },
  { a: 0, m: 0, r: 1.05, h: 0.35, k: 5 },
];

export function mountFace(stage: HTMLElement, text: HTMLElement): void {
  let look: Look = { ...START };
  const rows = Object.fromEntries((Object.keys(gripOf) as Part[]).map((k) => [k, text.querySelector<HTMLElement>(`[data-f="${k}"]`)!])) as Record<Part, HTMLElement>;
  const title = text.querySelector<HTMLElement>('.mood')!;
  const why = text.querySelector<HTMLElement>('.why')!;
  const styles = getComputedStyle(stage);
  const colors = { color: styles.getPropertyValue('--stock').trim(), hot: styles.getPropertyValue('--mark').trim() };

  const paper = createPaper(stage, {
    view: { x: [-4.5, 4.5], y: [-4.3, 6.6] },
    pad: { top: 6, right: 6, bottom: 8, left: 6 },
    label: '一張用函數畫的臉：嘴巴是拋物線，眉毛是絕對值函數，眼鏡是圓，頭髮是圓加上正弦波',
    draw: (p) => drawLook(p, look, { ...colors, width: Math.max(p.ux * 0.12, 3.2) }),
  });

  const grips = (Object.keys(gripOf) as Part[]).map((part): [Part, Grip] => [
    part,
    paper.grip({
      at: gripOf[part](look),
      label: NAMES[part],
      part,
      lock: (at) => gripOf[part](pull[part](look, at)),
      say: () => formula[part](look),
      move: (at) => {
        look = pull[part](look, at);
        write();
      },
    }),
  ]);

  const write = () => {
    for (const part of Object.keys(rows) as Part[]) rows[part].textContent = formula[part](look);
    [title.textContent, why.textContent] = mood(look);
    // 互相牽動（頭髮的尖端跟著頻率走），其他抓點也要跟上
    for (const [part, grip] of grips) if (!grip.held) grip.at = gripOf[part](look);
  };
  write();

  const set = (next: Look) => {
    look = next;
    write();
  };
  paper.attract((t) => {
    const s = t / 2.4;
    const i = Math.floor(s) % FACES.length;
    const k = Math.min((s % 1) * 2.4, 1);
    const e = k * k * (3 - 2 * k);
    const [from, to] = [FACES[i], FACES[(i + 1) % FACES.length]];
    set(Object.fromEntries((Object.keys(START) as (keyof Look)[]).map((key) => [key, from[key] + (to[key] - from[key]) * e])) as unknown as Look);
  }, 0);
  if (!reducedMotion()) paper.onTouch(() => light(null));
}
