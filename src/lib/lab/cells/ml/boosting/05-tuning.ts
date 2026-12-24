import { clamp, damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import data from '@/lib/lab/boosting/data/terrain.json';
import { folk, leafGreen } from '@/lib/lab/boosting/folk';
import { INK, rampRGB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';

const { rates, subs, score: GRID } = data;
const LOG = [Math.log10(rates[0]), Math.log10(rates.at(-1)!)];

/** 地形：每一格都真的跑過五折，格子中間用內插。值是 neg_log_loss，越接近 0 越好 */
export function height(lr: number, sub: number): number {
  const u = clamp(((Math.log10(lr) - LOG[0]) / (LOG[1] - LOG[0])) * (rates.length - 1), 0, rates.length - 1);
  const v = clamp(((sub - subs[0]) / (subs.at(-1)! - subs[0])) * (subs.length - 1), 0, subs.length - 1);
  const i = Math.min(rates.length - 2, Math.floor(u));
  const j = Math.min(subs.length - 2, Math.floor(v));
  const at = (y: number) => GRID[y][i] + (GRID[y][i + 1] - GRID[y][i]) * (u - i);
  return at(j) + (at(j + 1) - at(j)) * (v - j);
}
export const PEAK = Math.max(...GRID.flat());

type Mode = keyof typeof data.picks;
export const modeOf = (rate: string, sub: string): Mode => (rate === 'spread' ? (sub === 'spread' ? 'both' : 'rate') : sub === 'spread' ? 'sub' : 'grid');
export const picksOf = (mode: Mode, seed: number): number[][] => (mode === 'grid' ? data.picks.grid[0] : data.picks[mode][seed]);
export const bestOf = (picks: number[][]) => Math.max(...picks.map(([lr, s]) => height(lr, s)));
const GRID_BEST = bestOf(picksOf('grid', 42));
/** 四十三個亂數種子裡，這種抽法贏方格幾次 */
export const wins = (mode: Exclude<Mode, 'grid'>) => data.picks[mode].filter((p) => bestOf(p) > GRID_BEST).length;

interface Seedling {
  lr: number;
  sub: number;
  /** 0～1，還沒種下去是負的（等著） */
  grow: number;
}
export interface View {
  trees: Seedling[];
  /** 山亮了多少 */
  light: number;
}

const TOP = -PEAK;
const LOW = -Math.min(...GRID.flat());
/** 分數 → 山有多高 0～1。取對數再平方，山頂附近才看得出差別 */
const tall = (s: number) => (1 - Math.log(-s / TOP) / Math.log(LOW / TOP)) ** 2;
/** 整張地形最高的那一格 */
const SUMMIT = (() => {
  const row = GRID.findIndex((r) => r.includes(PEAK));
  return { lr: rates[GRID[row].indexOf(PEAK)], sub: subs[row] };
})();

export function layout(w: number, h: number) {
  const wide = w >= 640;
  const left = wide ? 52 : 34;
  const mapH = wide ? 96 : 84;
  const foot = 24;
  const X = (lr: number) => left + ((Math.log10(lr) - LOG[0]) / (LOG[1] - LOG[0])) * (w - left - 14);
  const mapTop = h - foot - mapH;
  const S = (sub: number) => mapTop + (1 - (sub - subs[0]) / (subs.at(-1)! - subs[0])) * (mapH - 20) + 10;
  const ground = mapTop - (wide ? 18 : 16);
  const sky = wide ? 66 : 58;
  const Y = (s: number) => ground - 6 - tall(s) * (ground - 6 - sky);
  return { wide, left, mapH, mapTop, ground, X, S, Y, foot };
}

let tile: HTMLCanvasElement | undefined;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, left, mapH, mapTop, ground, X, S, Y, foot } = layout(w, h);
  const size = wide ? 13 : 12;

  // 側面：每一個 learning_rate 最好與最差的高度
  const ridge = (pickOne: (...a: number[]) => number) => rates.map((lr, i) => [X(lr), Y(pickOne(...GRID.map((row) => row[i])))] as const);
  const fill = (points: readonly (readonly [number, number])[], color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(points[0][0], ground);
    points.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(points.at(-1)![0], ground);
    ctx.fill();
  };
  ctx.globalAlpha = 0.12 + 0.88 * v.light;
  fill(ridge(Math.max), '#14525a');
  fill(ridge(Math.min), '#0d414b');
  ctx.globalAlpha = 1;
  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, ground + 0.5);
  ctx.lineTo(w - 14, ground + 0.5);
  ctx.stroke();

  // 從天上看：同一片地，顏色越亮越高
  tile ??= bitmap(GRID.length * 4, rates.length * 4, (r, c) => {
    const s = height(10 ** (LOG[0] + ((LOG[1] - LOG[0]) * c) / (rates.length * 4 - 1)), subs.at(-1)! - ((subs.at(-1)! - subs[0]) * r) / (GRID.length * 4 - 1));
    // 分成一階一階的，像等高線
    return rampRGB('tide', 0.12 + 0.68 * (Math.round(tall(s) * 14) / 14));
  });
  ctx.globalAlpha = 0.16 + 0.84 * v.light;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tile, left, mapTop, w - left - 14, mapH);
  ctx.globalAlpha = 1;

  const ready = v.trees.filter((t) => t.grow > 0);
  const best = v.trees.length && ready.length === v.trees.length ? v.trees.reduce((a, b) => (height(b.lr, b.sub) > height(a.lr, a.sub) ? b : a)) : null;

  // 山頂插一面旗，知道離最好還差多少
  if (v.light > 0.5) {
    const x = X(SUMMIT.lr);
    const y = Y(PEAK);
    ctx.globalAlpha = v.light * 2 - 1;
    ctx.strokeStyle = INK.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - (wide ? 50 : 42));
    ctx.stroke();
    ctx.fillStyle = INK.cyan;
    ctx.beginPath();
    ctx.moveTo(x, y - (wide ? 50 : 42));
    ctx.lineTo(x + 16, y - (wide ? 44 : 37));
    ctx.lineTo(x, y - (wide ? 38 : 32));
    ctx.fill();
    ctx.font = `700 ${size}px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(`山頂 ${TOP.toFixed(3)}`, x - 7, y - (wide ? 44 : 37));
    ctx.globalAlpha = 1;
  }

  // 上下兩張圖是同一棵樹：用虛線連起來
  ctx.lineWidth = 1.5;
  ctx.setLineDash([2, 5]);
  for (const t of ready) {
    ctx.strokeStyle = t === best ? INK.white : '#6d949c';
    ctx.beginPath();
    ctx.moveTo(X(t.lr), Y(height(t.lr, t.sub)));
    ctx.lineTo(X(t.lr), S(t.sub));
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 俯瞰看到的是樹冠
  ready.forEach((t) => {
    const r = (wide ? 9 : 7.5) * Math.min(1, t.grow);
    ctx.fillStyle = t === best ? INK.white : INK.green;
    ctx.strokeStyle = INK.well;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(X(t.lr), S(t.sub), r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  // 側面看到的是整棵樹，站在自己的高度上
  const order = [...ready].sort((a, b) => a.sub - b.sub);
  for (const t of order) {
    const k = v.trees.indexOf(t);
    const g = Math.min(1, t.grow);
    const x = X(t.lr);
    const y = Y(height(t.lr, t.sub));
    // 旁邊擠著別棵的時候就不舉手，手會打架
    const alone = t === best && ready.every((o) => o === t || Math.abs(X(o.lr) - x) > 20);
    folk(ctx, { x, y: y + 2, h: (wide ? 44 : 34) * g, kind: k % 4, color: leafGreen(k * 3), mood: t === best ? 'happy' : 'calm', squash: g < 1 ? 1 - g : 0, edge: INK.bg, both: alone, up: alone ? 1 : 0 });
  }

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  if (best) {
    const s = -height(best.lr, best.sub);
    ctx.fillStyle = INK.white;
    ctx.font = `900 ${wide ? 50 : 32}px ${SANS}`;
    ctx.fillText(s.toFixed(3), wide ? 4 : 0, wide ? 44 : 28);
    ctx.font = `${wide ? 14 : 13}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('最好的 logloss，越低越好', wide ? 6 : 0, wide ? 66 : 47);
    ctx.fillText(`learning_rate 試了 ${new Set(v.trees.map((t) => t.lr)).size} 個值`, wide ? 6 : 0, wide ? 87 : 65);
  }

  ctx.font = `${size}px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.textBaseline = 'top';
  for (const lr of wide ? [0.001, 0.01, 0.1, 1] : [0.001, 1]) {
    ctx.textAlign = lr === 1 ? 'right' : 'center';
    ctx.fillText(String(lr), lr === 1 ? X(lr) + 8 : X(lr), h - foot + 7);
  }
  ctx.textAlign = 'center';
  ctx.fillText('learning_rate', (X(0.01) + X(0.1)) / 2, h - foot + 7);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const s of [0.6, 1]) ctx.fillText(s.toFixed(1), left - 12, S(s));
  if (wide) {
    ctx.save();
    ctx.translate(10, mapTop + mapH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText('subsample', 0, 0);
    ctx.restore();
  }
}

export default defineCell({
  ask: '九次機會，怎麼找最高點？',
  invite: '點 `[0.001, 0.03, 1]`，把排好的方格換成亂抽。',
  code: `
    param_dist = {
        "learning_rate": [[rate]],
        "subsample": [[sub]],
    }
    search = RandomizedSearchCV(
        XGBClassifier(random_state=42), param_dist, random_state=[[seed]],
        n_iter=9, scoring="neg_log_loss",
    )
    search.fit(X, y)
  `,
  params: {
    rate: pick('list', ['list', 'spread'], { label: 'learning_rate 要試哪些值', show: (o) => (o === 'list' ? '[0.001, 0.03, 1]' : 'loguniform(0.001, 1)') }),
    sub: pick('list', ['list', 'spread'], { label: 'subsample 要試哪些值', show: (o) => (o === 'list' ? '[0.6, 0.8, 1.0]' : 'uniform(0.6, 0.4)') }),
    seed: num(42, { min: 0, max: 42, label: '亂數種子' }),
  },
  height: 340,
  demo: [{ set: 'rate', to: 'spread', hold: 2800 }],
  note: '整張地形先在 Mac 上跑好 225 組、每組五折，落在格子中間的用內插。清單裡的三個 learning_rate 是範圍的頭、中、尾。兩邊都給清單時，RandomizedSearchCV 抽出來不會重複，九次剛好把 3×3 的方格跑完一遍，就是 grid search。',
  leaves: '旋鈕會調了。可是樹一定要一層一層長得整整齊齊嗎？',

  run(out) {
    const view: View = { trees: [], light: 0 };
    out.canvas({ height: (w) => (w >= 640 ? [290, 390] : [250, 280]), label: '九棵樹種在山上' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      let busy = false;
      const all = view.trees.every((t) => t.grow >= 1);
      for (const t of view.trees) {
        if (t.grow >= 1) continue;
        busy = true;
        const before = t.grow;
        t.grow = out.reduced ? 1 : t.grow + dt * 5;
        if (before <= 0 && t.grow > 0) sound.tone({ freq: 260 + 420 * tall(height(t.lr, t.sub)), type: 'sine', attack: 0.002, release: 0.09, gain: 0.09, id: `plant-${view.trees.indexOf(t)}` });
      }
      const want = all ? 1 : 0;
      view.light = damp(view.light, want, out.reduced ? 1e3 : want ? 5 : 14, dt);
      if (!busy && Math.abs(view.light - want) < 0.01) return false;
    });

    return ({ rate, sub, seed }, changed) => {
      const mode = modeOf(rate, sub);
      const picks = picksOf(mode, seed);
      // 方格不吃亂數種子：換種子時樹不用重種
      const same = view.trees.length === picks.length && picks.every(([lr, s], i) => view.trees[i].lr === lr && view.trees[i].sub === s);
      const first = changed.length === 3;
      if (!same) {
        view.trees = picks.map(([lr, s], i) => ({ lr, sub: s, grow: first || out.reduced ? 1 : -0.35 * i - 0.2 }));
        if (first) view.light = 1;
      }
      const best = bestOf(picks);
      const kinds = new Set(picks.map((p) => p[0])).size;
      view.trees.length && (out.el.querySelector('canvas')?.setAttribute('aria-label', `九次搜尋，learning_rate 試到 ${kinds} 個不同的值，最好的 logloss ${(-best).toFixed(3)}`));
      if (mode === 'grid') out.say(changed.includes('seed') && changed.length === 1 ? '方格不靠亂數，換種子還是同樣那九個點。' : '從側面看，九棵樹只剩三棵：重要的那根軸，只試到 3 個值。');
      else if (mode === 'sub') out.say(`只亂抽 subsample，43 個種子贏方格 ${wins('sub')} 次；亂抽 learning_rate 贏 ${wins('rate')} 次。`);
      else if (best > GRID_BEST) out.say(`一樣九次，learning_rate 試到 9 個不同的值。${(-best).toFixed(3)}，贏過方格的 ${(-GRID_BEST).toFixed(3)}。`);
      else out.say(`這次手氣差，${(-best).toFixed(3)} 輸給方格。43 個種子裡，亂抽贏了 ${wins(mode)} 次。`);
    };
  },
});
