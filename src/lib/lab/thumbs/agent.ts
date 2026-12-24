import { INK } from '../colors';
import { MONO } from '../plot';
import type { Thumb } from './types';

type Kind = 'ask' | 'think' | 'act' | 'see' | 'answer';
interface Row {
  kind: Kind;
  text: string;
}

const TOOLS = {
  get_current_time: () => new Date().toTimeString().slice(0, 8),
  // 只吃數字和四則，跟 notebook 的 calculator 一樣先檢查再算
  calculator: (expression: string) => {
    if (!/^[\d+\-*/(). ]+$/.test(expression)) return '錯誤：只接受數字';
    return String(Function(`return (${expression})`)());
  },
};

/**
 * 手刻的 ReAct 迴圈，工具真的會跑。模型的位置放的是三條 if：
 * 看得懂迴圈就好，這裡沒有語言模型，也不假裝有。
 */
export function react(): Row[] {
  const log: Row[] = [{ kind: 'ask', text: '離半夜十二點還有幾分鐘？' }];
  const seen = () => log.filter((r) => r.kind === 'see').map((r) => r.text);
  for (let step = 0; step < 5; step++) {
    const [clock, minutes] = seen();
    if (!clock) {
      log.push({ kind: 'think', text: '我沒有時鐘，得去問' }, { kind: 'act', text: 'get_current_time()' });
      log.push({ kind: 'see', text: TOOLS.get_current_time() });
    } else if (!minutes) {
      const [h, m] = clock.split(':').map(Number);
      const sum = `24*60-(${h}*60+${m})`;
      log.push({ kind: 'think', text: '心算會錯，用計算機' }, { kind: 'act', text: `calculator("${sum}")` });
      log.push({ kind: 'see', text: TOOLS.calculator(sum) });
    } else {
      log.push({ kind: 'answer', text: `還有 ${minutes} 分鐘` });
      break;
    }
  }
  return log;
}

const LOOK: Record<Kind, { tag: string; color: string }> = {
  ask: { tag: '問', color: INK.white },
  think: { tag: 'Thought', color: INK.dim },
  act: { tag: 'Action', color: INK.blue },
  see: { tag: 'Observation', color: INK.green },
  answer: { tag: 'Answer', color: INK.white },
};
const CPS = 26;

/** 想、做、看，再想一次。時鐘是你電腦上的時鐘 */
const thumb: Thumb = {
  ratio: 1.45,
  start: 5,
  alt: 'agent 的紀錄一行一行打出來：先想、再用工具、看結果，最後回答',
  make() {
    let log = react();
    let round = -1;
    return (ctx, w, h, t) => {
      // 每一輪重新問一次，時間才會是現在
      const LOOP = 13;
      if (Math.floor(t / LOOP) !== round) {
        round = Math.floor(t / LOOP);
        log = react();
      }
      let left = (t % LOOP) * CPS;
      const size = Math.min(w / 26.5, h / 18.4);
      const pad = size * 1.3;
      let y = pad;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      for (const row of log) {
        if (left <= 0) break;
        const { tag, color } = LOOK[row.kind];
        const big = row.kind === 'ask' || row.kind === 'answer';
        const chars = [...row.text];
        const text = chars.slice(0, Math.floor(left)).join('');
        left -= chars.length + (row.kind === 'see' ? 14 : 6);
        if (row.kind === 'think' || row.kind === 'answer') y += size * 0.75;
        ctx.fillStyle = color;
        if (big) {
          ctx.font = `700 ${size * 1.42}px ${MONO}`;
          ctx.fillText(text, pad, y);
          y += size * 2.1;
        } else {
          ctx.fillRect(pad, y + size * 0.05, size * 0.22, size * 1.2);
          ctx.font = `${size * 0.82}px ${MONO}`;
          ctx.globalAlpha = 0.8;
          ctx.fillText(tag, pad + size * 0.75, y + size * 0.2);
          ctx.globalAlpha = 1;
          ctx.font = `${row.kind === 'see' ? '700 ' : ''}${size}px ${MONO}`;
          ctx.fillText(text, pad + size * 6.9, y + size * 0.08);
          y += size * 1.62;
        }
        if (left <= 0 && t % 1 < 0.6) {
          const tx = big ? pad : pad + size * 6.9;
          ctx.fillRect(tx + ctx.measureText(text).width + 3, y - size * (big ? 2 : 1.5), size * 0.55, size * 1.1);
        }
      }
    };
  },
};
export default thumb;
