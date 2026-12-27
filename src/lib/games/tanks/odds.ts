/**
 * 「現在誰會贏」：把 AI 自己估的局勢換算成勝率。兩隊各用自己看得到的東西估一次，再取平均。
 * 它假設接下來都由 AI 來開，所以真人或別種電腦下場時只能參考。
 */
import type { Brain } from './brain';
import { loadBrain } from './models';
import { TICKS, type LawName } from './rules';
import type { BattleEvent, BattleState } from './TankCore';

/** 局勢差換成勝率的倍率，用 AI 對打的結果校正過（ml-training/tank-rl/calibrate.ts） */
const STEEP: Record<LawName, number> = { now: 4.65, thick: 3.73, gate: 3.71, hunt: 10.4 };
/** 幾拍估一次 */
const EVERY = 4;
const NAMES = ['藍隊', '紅隊'];

/** 藍隊的勝率，0～1 */
export function blueOdds(brain: Brain, s: BattleState, law: LawName): number {
  if (s.over) return s.winner === null ? 0.5 : 1 - s.winner;
  return 1 / (1 + Math.exp((-STEEP[law] * (brain.mood(s, 0) - brain.mood(s, 1))) / 2));
}

interface Moment { tick: number; text: string }

export function createOdds(root: HTMLElement) {
  const bar = root.querySelector<HTMLElement>('[data-odds]')!;
  const chart = root.querySelector<HTMLElement>('[data-turn]')!;
  let brain: Brain | null = null;
  let law: LawName = 'now';
  let line: { tick: number; p: number }[] = [];
  let moments: Moment[] = [];
  let game = 0;

  const show = (p: number) => {
    bar.style.setProperty('--blue', `${(p * 100).toFixed(1)}%`);
    const lead = Math.round(p * 100);
    bar.querySelector('b')!.textContent = `${lead}%`;
    bar.querySelector('i')!.textContent = `${100 - lead}%`;
    bar.setAttribute('aria-label', `AI 估計藍隊勝率 ${lead}%`);
  };

  return {
    /** null：這種場子它不會估（四隊） */
    start(rules: LawName | null) {
      const mine = ++game;
      brain = null;
      line = [];
      moments = [];
      bar.hidden = true;
      chart.hidden = true;
      if (!rules) return;
      law = rules;
      loadBrain(law === 'now' ? 'brain' : law).then(
        (b) => {
          if (mine !== game) return;
          brain = b;
          show(0.5);
          bar.hidden = false;
        },
        // 沒有勝率條一樣能玩
        (error) => console.warn('勝率條載入失敗', error),
      );
    },

    feed(events: BattleEvent[], s: BattleState) {
      if (!brain) return;
      const last = line.at(-1);
      const lost = [0, 0];
      for (const e of events) {
        if (e.type === 'kill' && !(s.over && !e.by.length)) lost[s.tanks[e.tank].team]++;
        else if (e.type === 'base' && last) moments.push({ tick: s.tick, text: `${NAMES[1 - e.team]}打中${NAMES[e.team]}的主堡` });
      }
      lost.forEach((n, team) => n && moments.push({ tick: s.tick, text: `${NAMES[team]}少了${n === 1 ? '一' : ['', '', '兩', '三', '四'][n]}台` }));
      if (!s.over && s.tick % EVERY && !lost[0] && !lost[1]) return;
      const p = blueOdds(brain, s, law);
      line.push({ tick: s.tick, p });
      show(p);
    },

    /** 結束後畫出整場的勝率，標出最關鍵的那一下 */
    finish(s: BattleState) {
      if (line.length < 8) return;
      const at = (tick: number) => line.reduce((a, b) => (Math.abs(b.tick - tick) < Math.abs(a.tick - tick) ? b : a)).p;
      let best: { m: Moment; from: number; to: number } | null = null;
      for (const m of moments) {
        // 最後一下一定跳到 0 或 100，不算翻盤
        if (m.tick >= s.tick) continue;
        const from = at(m.tick - 8);
        const to = at(m.tick + 4);
        if (!best || Math.abs(to - from) > Math.abs(best.to - best.from)) best = { m, from, to };
      }
      const W = 380;
      const H = 72;
      const x = (tick: number) => (tick / s.tick) * W;
      const y = (p: number) => H - 4 - p * (H - 8);
      const path = line.map((q, i) => `${i ? 'L' : 'M'}${x(q.tick).toFixed(1)} ${y(q.p).toFixed(1)}`).join('');
      const mark = best && `<line x1="${x(best.m.tick)}" x2="${x(best.m.tick)}" y1="0" y2="${H}" stroke="#ffc61a" stroke-width="2"/>`;
      chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${path}L${W} ${H}L0 ${H}Z" fill="#3aa0ff" /><path d="${path}L${W} 0L0 0Z" fill="#ff5a4a" />${mark ?? ''}</svg><p></p>`;
      const pct = (p: number) => `${Math.round(p * 100)}%`;
      chart.querySelector('p')!.textContent = best && Math.abs(best.to - best.from) > 0.1
        ? `最關鍵是第 ${Math.round(best.m.tick / TICKS)} 秒：${best.m.text}，藍隊勝率 ${pct(best.from)} → ${pct(best.to)}。`
        : '整場都很接近，最後才分出勝負。';
      chart.hidden = false;
    },
  };
}
