/**
 * 網址在輸入框裡怎麼排。先縮字排成一行；真的放不下才換行，而且盡量只在 / ? & 後面換，網域不切開。
 *
 * textarea 不能塞 <wbr>，塞看不見的字元又會跟著被複製走。
 * 所以反過來：配上 line-break: anywhere（滿了就換行），調整文字區的寬度，讓「滿了」剛好發生在 / 後面。
 * 第一行和後面幾行可以不一樣寬：後面幾行往右縮一點（text-indent 給負的），像書上排長網址那樣。
 */

export interface Fit {
  /** 字多大，px */
  px: number;
  /** 第一行多寬，px */
  width: number;
  /** 第二行起往右縮多少，px */
  indent: number;
  /** 每一行從第幾個字開始 */
  starts: number[];
}

/** 整段就是一串不能斷的東西嗎。網址裡可以有中文 */
export const isUrlLike = (text: string) => /^(https?:\/\/\S+|[!-~]{12,})$/i.test(text);

/** 在第 i 個字前面換行有多糟。0 是剛好在 / ? & 後面 */
function costs(text: string): number[] {
  const scheme = /^[a-z]+:\/\//i.exec(text)?.[0].length ?? 0;
  const slash = text.slice(scheme).search(/[/?#]/);
  const host = slash < 0 ? text.length : scheme + slash;
  return Array.from(text, (_, i) => {
    if (i < scheme) return 100;
    if (i === scheme) return 0;
    if (i <= host) return text[i - 1] === '.' ? 20 : 100;
    if (/[/?&]/.test(text[i - 1])) return 0;
    return /[=#,;:+%._-]/.test(text[i - 1]) ? 1 : CUT;
  });
}
/** 一個字或一串號碼被切成兩截 */
const CUT = 4;
const isLess = (a: number[], b: number[]) => {
  const i = a.findIndex((v, k) => v !== b[k]);
  return i >= 0 && a[i] < b[i];
};

/**
 * em[i] 是前 i 個字的寬度，以字級為單位（所以比文字多一個）。
 * oneLine 是縮到多小還願意排成一行，sizes 是換行時依序試的字級。
 */
export function fitUrl(text: string, em: number[], { width, base, oneLine, sizes }: { width: number; base: number; oneLine: number; sizes: number[] }): Fit {
  const n = text.length;
  // 量出來的和瀏覽器實際排的會差一點點，留 1% 才不會多掉一個字到下一行
  const single = Math.min(base, Math.floor((width * 0.99) / em[n]));
  if (single >= oneLine) return { px: single, width, indent: 0, starts: [0] };

  const cost = costs(text);
  /** 第一行到 from 為止，後面每行 room 寬（以字級為單位） */
  const wrap = (from: number, room: number) => {
    const starts = [0, from];
    let start = from;
    let bad = cost[from];
    for (let i = from + 1; i < n; i++) {
      if (em[i + 1] - em[start] <= room) continue;
      starts.push((start = i));
      bad += cost[i];
    }
    return { starts, bad };
  };

  const small = sizes.at(-1)!;
  type Try = Fit & { bad: number };
  /** 排在前面的先比，一樣才比下一個 */
  const search = (sizes: number[], order: (t: Try) => number[]) => {
    let best = null as Try | null;
    for (const px of sizes) {
      for (let from = 2; from < n && em[from] * px <= width; from++) {
        if (cost[from] > 20) continue;
        const first = Math.min(width, ((em[from] + em[from + 1]) / 2) * px);
        for (let rest = first; rest > width * 0.4; rest -= 1) {
          const { starts, bad } = wrap(from, rest / px);
          // 第一行用後面那麼寬也剛好在這裡滿，就對齊：只縮兩三 px 看起來像排歪了
          const head = em[from] * px + 1.5 <= rest ? rest : first;
          const next = { px, width: head, indent: head - rest, starts, bad };
          if (best && !isLess(order(next), order(best))) continue;
          // 量得有一點誤差，換行的位置也不能變
          const same = [-1.5, 1.5].every((off) => wrap(from, (rest + off) / px).starts.join() === starts.join());
          if (same) best = next;
        }
      }
      if (best?.bad === 0) break;
    }
    return best;
  };
  // 幾百個字的就不找了，字小、切在哪都一樣難讀
  let best = n > 400 ? null : search(sizes, (t) => [t.bad, t.starts.length, t.indent]);
  // 反正有字會被切開，縮排就只是浪費寬度：改成行數最少，網域照樣不切
  if (best?.starts.some((i) => cost[i] === CUT)) best = search([small], (t) => [Number(t.bad >= 100), t.starts.length, t.indent > 0 ? 1 : 0, t.bad]);
  if (!best) {
    const whole = wrap(0, width / small).starts.slice(1);
    return { px: small, width, indent: 0, starts: whole };
  }
  const { bad: _, ...fit } = best;
  return fit;
}
