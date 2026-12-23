/** 首頁那一格：一群人投票。boosting/01 的迷你版，不用任何背景知識也看得懂。 */
import { createRng, damp } from '@/lib/kit';
import { INK, mix } from './colors';
import { defineCell } from './live/cell';
import { num } from './live/params';
import { axes, MONO, SANS, type Ctx } from './plot';

/** n 個人各自有 p 的機率猜對，過半數猜對的機率。n 是奇數，不會平手 */
export function majority(n: number, p: number): number {
  // 從最可能的那一項往兩邊乘，避免 n 大時階乘爆掉
  let logC = 0;
  const logs: number[] = [];
  for (let k = 0; k <= n; k++) {
    logs.push(logC + k * Math.log(p) + (n - k) * Math.log(1 - p));
    logC += Math.log(n - k) - Math.log(k + 1);
  }
  return logs.reduce((sum, l, k) => (k > n / 2 ? sum + Math.exp(l) : sum), 0);
}

interface Person {
  x: number;
  y: number;
  /** 身高 px */
  h: number;
  /** 舉手 0～1 */
  up: number;
  right: boolean;
}

export interface CrowdView {
  people: Person[];
  voters: number;
  accuracy: number;
  /** 目前跑了幾輪、對了幾輪 */
  rounds: number;
  wins: number;
  /** 這一輪對了嗎 */
  won: boolean;
}

/** 把 n 個人排進 w×h：試每一種排數，取人最大的那種 */
export function seats(n: number, w: number, h: number): { x: number; y: number; h: number }[] {
  let best = { size: 0, rows: 1, cols: n };
  for (let rows = 1; rows <= n; rows++) {
    const cols = Math.ceil(n / rows);
    const size = Math.min(w / (cols + 0.5) / 0.62, h / (1 + (rows - 1) * 0.74));
    if (size > best.size) best = { size, rows, cols };
  }
  const size = Math.min(best.size, h * 0.86);
  const { rows } = best;
  const dx = Math.min(size * 0.62, w / (best.cols + 0.5));
  const dy = size * 0.74;
  const top = (h - size - dy * (rows - 1)) / 2;
  const out = [];
  for (let r = 0, left = n; r < rows; r++) {
    // 後排先坐滿；最後一排不滿就置中
    const count = Math.min(Math.ceil(left / (rows - r)), left);
    // 前後排錯開半個肩膀，像坐在觀眾席
    const shift = rows > 1 ? ((r % 2) - 0.5) * dx * 0.5 : 0;
    for (let c = 0; c < count; c++) out.push({ x: w / 2 + shift + (c - (count - 1) / 2) * dx, y: top + r * dy + size, h: size });
    left -= count;
  }
  return out;
}

function person(ctx: Ctx, p: Person) {
  const { x, y, h, up } = p;
  const u = h / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  const body = mix('#1b4b58', INK.green, up);
  // 舉起來的手先畫，才會在身體後面
  ctx.strokeStyle = body;
  ctx.lineCap = 'round';
  ctx.lineWidth = 11;
  const a = (-0.15 - 0.62 * up) * Math.PI;
  ctx.beginPath();
  ctx.moveTo(13, -40);
  ctx.lineTo(13 + Math.cos(a) * -8 + 8 * up, -40 + 24 * (1 - up) - 34 * up);
  ctx.stroke();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-22, 0);
  ctx.lineTo(-22, -30);
  ctx.arc(0, -30, 22, Math.PI, 0);
  ctx.lineTo(22, 0);
  ctx.fill();
  // 同色的邊把前後排分開
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK.bg;
  ctx.stroke();
  ctx.fillStyle = mix('#2c6473', INK.white, up);
  ctx.beginPath();
  ctx.arc(0, -66, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawCrowd(ctx: Ctx, w: number, h: number, v: CrowdView) {
  const wide = w >= 720;
  const crowdW = wide ? w * 0.6 : w;
  for (const p of v.people) person(ctx, p);

  const rate = v.rounds ? v.wins / v.rounds : 0;
  const x = wide ? crowdW + 44 : 0;
  const rw = w - x;
  const numberY = wide ? 78 : h - 116;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.white;
  ctx.font = `900 ${wide ? 100 : 62}px ${SANS}`;
  ctx.fillText(`${(rate * 100).toFixed(1)}`, x, numberY);
  const nw = ctx.measureText((rate * 100).toFixed(1)).width;
  ctx.font = `900 ${wide ? 44 : 28}px ${SANS}`;
  ctx.fillText('%', x + nw + 6, numberY);
  ctx.font = `${wide ? 14 : 13}px ${MONO}`;
  ctx.fillStyle = INK.dim;
  if (wide) ctx.fillText(`多數決猜對的比例，投了 ${v.rounds.toLocaleString('en-US')} 輪`, x, numberY + 28);
  else {
    ctx.textAlign = 'right';
    ctx.fillText('多數決猜對', w, numberY - 20);
    ctx.fillText(`${v.rounds.toLocaleString('en-US')} 輪`, w, numberY);
  }

  const top = wide ? numberY + 44 : numberY + 14;
  const ax = axes(ctx, { box: [x - 2, top, rw - 8, h - top], x: [1, 201], y: [0, 1], xticks: [1, 51, 101, 151, 201], yticks: [0, 0.5, 1], size: 12 });
  ax.hline(v.accuracy, { color: INK.faint, dash: [3, 4], width: 1.5 });
  const xs = Array.from({ length: 51 }, (_, i) => 1 + i * 4);
  ax.line(xs, xs.map((n) => majority(n, v.accuracy)), { color: INK.green, width: 2.5 });
  ax.scatter([v.voters], [majority(v.voters, v.accuracy)], { r: 7, color: INK.white, edge: INK.bg });
}

export default defineCell({
  ask: '每個人都只有六成準。一群人投票，會準到幾成？',
  invite: '把 `voters` 往右拖，多找幾個人來投。',
  code: `
    voters   = [[voters]]
    accuracy = [[accuracy]]

    votes = rng.random(voters) < accuracy  # 每個人各猜各的
    votes.sum() > voters / 2  # 過半數舉手，就算猜對
  `,
  params: {
    voters: num(1, { min: 1, max: 201, step: 2, label: '投票的人數' }),
    accuracy: num(0.6, { min: 0.3, max: 0.9, step: 0.01, label: '每個人猜對的機率' }),
  },
  height: 300,
  demo: [{ set: 'voters', to: 101, ms: 3200, hold: 3200 }],

  run(out) {
    const rng = createRng(7);
    const view: CrowdView = { people: [], voters: 0, accuracy: 0.6, rounds: 0, wins: 0, won: true };
    let beat = 0;
    const stage = out.canvas(
      { height: [300, 400], label: '一群人投票' },
      (ctx, w, h) => drawCrowd(ctx, w, h, view),
    );
    const area = () => (stage.width >= 720 ? [stage.width * 0.6, stage.height] : [stage.width, stage.height - 180]);

    const elect = (n: number, p: number) => {
      let right = 0;
      for (let i = 0; i < n; i++) if (rng.next() < p) right++;
      return right > n / 2;
    };
    const tally = (rounds: number) => {
      for (let i = 0; i < rounds && view.rounds < 40000; i++) {
        view.rounds++;
        if (elect(view.voters, view.accuracy)) view.wins++;
      }
    };
    const vote = () => {
      let right = 0;
      for (const p of view.people) if ((p.right = rng.next() < view.accuracy)) right++;
      view.won = right > view.people.length / 2;
    };

    out.loop((dt) => {
      const [w, h] = area();
      const seat = seats(view.people.length, w, h);
      view.people.forEach((p, i) => {
        // 新來的直接出現在自己的位子，不要從同一個門擠進來
        if (!p.h) ({ x: p.x, y: p.y } = seat[i]);
        const k = out.reduced ? 1e3 : 30;
        p.x = damp(p.x, seat[i].x, k, dt);
        p.y = damp(p.y, seat[i].y, k, dt);
        p.h = damp(p.h, seat[i].h, k, dt);
        p.up = damp(p.up, p.right ? 1 : 0, 16, dt);
      });
      if ((beat += dt) > 0.75) {
        beat = 0;
        if (!out.reduced) vote();
      }
      // 畫面上一次投一輪，背後同時多投幾百輪，比例才會自己穩下來
      tally(120);
    });

    return ({ voters, accuracy }) => {
      view.voters = voters;
      view.accuracy = accuracy;
      view.rounds = view.wins = 0;
      tally(600);
      while (view.people.length < voters) view.people.push({ x: 0, y: 0, h: 0, up: 0, right: rng.next() < accuracy });
      view.people.length = voters;
      const p = majority(voters, accuracy);
      stage.label = `${voters} 個人投票，每人 ${Math.round(accuracy * 100)}% 準，多數決 ${(p * 100).toFixed(1)}% 準`;
      if (accuracy < 0.5 && voters > 20) out.say(`個個不到五成，人越多，錯得越穩。${voters} 個人只剩 ${(p * 100).toFixed(1)}%。`);
      else if (accuracy === 0.5) out.say('剛好五成，再多人也是丟硬幣。');
      else if (voters >= 51) out.say(`每個人還是 ${Math.round(accuracy * 100)}% 準，合起來就有 ${(p * 100).toFixed(1)}%。換成樹來投，就是隨機森林。`);
      else out.say(null);
    };
  },
});
