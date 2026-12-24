import { damp, sound } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { pick, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Box, type Ctx } from '@/lib/lab/plot';
import { act, catchRate, policyFor, type Eyes } from '@/lib/lab/rl/catch';
import { drawCourt, Match } from '@/lib/lab/rl/court';
import { handOver, steer, undoDemo } from '@/lib/lab/rl/play';

const GRID = 5;

export interface View {
  m: Match;
  eyes: Eyes;
  mine: boolean;
  /** 長期接得到幾成 */
  rate: number;
  turn: number;
}

const NAMES = ['paddle', 'fruit_x', 'fruit_y'] as const;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { m, eyes, mine } = v;
  const wide = w >= 720;
  const mid = w >= 480 && !wide;
  const cw = wide ? (w - 250) / 2 : (w - 14) / 2;
  const top = wide ? 30 : 84;
  const left: Box = [0, top, cw, h - top];
  const right: Box = [w - cw, top, cw, h - top];
  // 換你玩的時候，真正的畫面關燈，水果落地才亮一下
  const dark = mine && !m.landed;
  const basket = mine ? INK.touch : INK.dim;
  drawCourt(ctx, left, m, { dark, basket, turn: v.turn });
  drawCourt(ctx, right, m, { eyes, basket, turn: v.turn });
  ctx.strokeStyle = INK.orange;
  ctx.lineWidth = 2;
  ctx.strokeRect(right[0] + 1, top + 1, cw - 2, h - top - 2);

  const ty = wide ? 19 : 74;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 ${wide ? 16 : 14}px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.white;
  ctx.fillText('真正的畫面', 0, ty);
  ctx.fillStyle = INK.orange;
  ctx.fillText(mine ? '你只看得到這樣' : '它看得到的', right[0], ty);
  if (dark) {
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'center';
    ctx.font = `15px ${SANS}`;
    ctx.fillText('先遮住', cw / 2, top + (h - top) / 2);
  }

  /* 中間：觀察裡的那幾個數字 */
  const n = m.grid - 1;
  const values = [m.g.paddle / n, m.g.x / n, m.g.y / n];
  const on = [eyes.paddle, eyes.x, eyes.y];
  const last = m.got.slice(-20);
  const pct = `${Math.round(v.rate * 100)}%`;
  if (wide) {
    const x = cw + 26;
    const bw = w - 2 * cw - 52;
    NAMES.forEach((name, i) => {
      const y = top + 26 + i * 48;
      ctx.textAlign = 'left';
      ctx.font = `15px ${MONO}`;
      ctx.fillStyle = on[i] ? INK.white : INK.dim;
      ctx.fillText(name, x, y);
      ctx.textAlign = 'right';
      ctx.font = `${on[i] ? 800 : 400} 20px ${MONO}`;
      ctx.fillStyle = on[i] ? INK.orange : INK.dim;
      ctx.fillText(on[i] ? values[i].toFixed(2) : '沒給', x + bw, y);
      // 從真的畫面牽一條線到它的腦袋
      ctx.strokeStyle = on[i] ? INK.orange : INK.raise;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cw + 4, y + 13);
      ctx.lineTo(w - cw - 4, y + 13);
      ctx.stroke();
      if (on[i]) {
        ctx.fillStyle = INK.orange;
        ctx.beginPath();
        ctx.moveTo(w - cw - 2, y + 13);
        ctx.lineTo(w - cw - 11, y + 8);
        ctx.lineTo(w - cw - 11, y + 18);
        ctx.fill();
      }
    });
    const y = top + 212;
    ctx.textAlign = 'left';
    ctx.fillStyle = INK.white;
    if (mine) {
      const hit = m.got.filter(Boolean).length;
      ctx.font = `800 40px ${MONO}`;
      ctx.fillText(`${hit}/${m.got.length}`, x, y);
      ctx.font = `14px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText('你接到的', x, y + 24);
    } else {
      ctx.font = `800 40px ${MONO}`;
      ctx.fillText(pct, x, y);
      ctx.font = `14px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(v.rate > 0.99 ? '一顆都不會漏' : '最厲害也只接得到這麼多', x, y + 24);
    }
    dots(ctx, x, y + 46, bw, last);
    return;
  }
  const step = w / 3;
  NAMES.forEach((name, i) => {
    const x = i * step;
    ctx.textAlign = 'left';
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = on[i] ? INK.white : INK.dim;
    ctx.fillText(name, x, 11);
    ctx.font = `${on[i] ? 800 : 400} 17px ${MONO}`;
    ctx.fillStyle = on[i] ? INK.orange : INK.dim;
    ctx.fillText(on[i] ? values[i].toFixed(2) : '沒給', x, 31);
  });
  ctx.fillStyle = INK.white;
  ctx.font = `800 18px ${MONO}`;
  const big = mine ? `${m.got.filter(Boolean).length}/${m.got.length}` : pct;
  ctx.fillText(big, 0, 53);
  const at = ctx.measureText(big).width + 7;
  ctx.font = `13px ${SANS}`;
  ctx.fillStyle = INK.dim;
  const label = mine ? '你接到的' : mid && v.rate < 0.99 ? '最厲害也只接得到這麼多' : '接得到';
  ctx.fillText(label, at, 52);
  const from = at + ctx.measureText(label).width + 12;
  dots(ctx, from, 47, w - from, last);
}

/** 最近幾顆：綠的接到，紅的空心是漏接 */
function dots(ctx: Ctx, x: number, y: number, w: number, got: boolean[]) {
  const step = 13;
  const fit = got.slice(-Math.floor((w + 3) / step));
  fit.forEach((ok, i) => {
    ctx.beginPath();
    ctx.arc(x + 5 + i * step, y, ok ? 4.5 : 3.6, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.fillStyle = INK.green;
    ctx.strokeStyle = INK.red;
    if (ok) ctx.fill();
    else ctx.stroke();
  });
}

export default defineCell({
  ask: '它看到的，跟你看到的一樣嗎？',
  invite: '點掉 `fruit_x`，看右邊那個畫面變成什麼。',
  code: `
    def _obs(self):  # 它只看得到這幾個數字
        return [[[paddle|paddle, ]][[x|fruit_x, ]][[y|fruit_y]]]
    def step(self, action):
        self.fruit_y -= 1
        if self.fruit_y <= 0:  # 落到底了，結算這顆
            reward = 1.0 if self.paddle == self.fruit_x else -1.0
    action = [[who]](obs)
  `,
  params: {
    paddle: snip(true, { label: '告訴它木板在哪' }),
    x: snip(true, { label: '告訴它水果在哪一行' }),
    y: snip(true, { label: '告訴它水果多高' }),
    who: pick('policy', ['policy', 'you'], { label: '誰來玩' }),
  },
  height: 330,
  demo: [{ set: 'x', to: false, hold: 3400 }],
  note: '右邊那張圖只用 obs 裡的數字畫：少一個，就把那個東西畫在所有可能的位置。企鵝沒有記憶，用的是在這些數字底下最好的打法，成績是精確算出來的，不是抽樣。notebook 的 obs 另外除以 4，縮到 0～1。',
  leaves: '環境寫好、檢查過了。讓它從亂按開始練，多久會贏過你？',

  run(out) {
    const rng = createRng(out.thumb ? 4 : 11);
    const view: View = { m: new Match(GRID, rng), eyes: { paddle: true, x: true, y: true }, mine: false, rate: 1, turn: 0 };
    let habit = policyFor(view.eyes);
    let rest = 0.4;
    const queue: number[] = [];
    const stage = out.canvas({ height: (w) => (w < 480 ? [280, 330] : [270, 400]), label: '接水果' }, (ctx, w, h) => draw(ctx, w, h, view));
    steer(
      out,
      stage,
      () => {
        if (out.values.who !== 'you') out.set('who', 'you');
      },
      { middle: () => view.mine, press: (dir) => queue.length < 2 && queue.push(dir + 1) },
    );
    undoDemo(out, () => out.set('x', true));

    const mineSays = () => {
      const { eyes } = view;
      const n = view.m.got.length;
      const hit = view.m.got.filter(Boolean).length;
      if (!eyes.x) return `${n} 顆接到 ${hit} 顆。不知道水果在哪一行，你也只能猜。`;
      if (!eyes.paddle) return `${n} 顆接到 ${hit} 顆。看不到自己，先往一邊撞牆再數步。`;
      return `${n} 顆接到 ${hit} 顆。給這些數字就夠玩了。`;
    };

    out.loop((dt) => {
      const { m } = view;
      m.tick(dt, out.reduced ? 0.01 : 0.17);
      view.turn = damp(view.turn, m.lean * 0.8, 12, dt);
      if (!m.still) return;
      if (m.landed) {
        if (m.since === 0 && view.mine) {
          if (m.landed > 0) sound.chord(['E5', 'B5'], { strum: 0.05, gain: 0.06 });
          else sound.thud({ freq: 80 });
          out.say(mineSays());
        }
        if (m.since > (view.mine ? 0.9 : 0.42)) {
          m.next();
          rest = 0.1;
        }
        return;
      }
      if (view.mine) {
        const a = queue.shift();
        if (a !== undefined) m.step(a);
        return;
      }
      rest -= dt;
      if (rest > 0) return;
      rest = out.reduced ? 0.35 : 0.06;
      m.step(act(habit, view.eyes, m.g));
    });

    return ({ paddle, x, y, who }, changed) => {
      const eyes = { paddle, x, y };
      view.eyes = eyes;
      habit = policyFor(eyes);
      view.rate = catchRate(habit, eyes, GRID);
      const pct = Math.round(view.rate * 100);
      if (changed.length) {
        queue.length = 0;
        view.m.got = [];
      }
      if (changed.includes('who')) {
        view.mine = who === 'you';
        if (view.mine) handOver(out, stage);
      }
      const gone = [!paddle && 'paddle', !x && 'fruit_x', !y && 'fruit_y'].filter(Boolean).join('、');
      stage.label = `接水果。左邊是真正的畫面，右邊是只用觀察畫出來的${gone ? `，少了 ${gone}` : ''}，最多接得到 ${pct}%`;

      if (view.mine) out.say('按左右鍵走一步，下鍵不動；或點圖的左、中、右。看右邊玩。');
      else if (paddle && x) out.say(y ? '三個數字就畫得出整個遊戲，所以一顆都不漏。' : '`fruit_y` 拿掉也沒差：趕過去站好就行。還是 100%。');
      else if (!x) out.say(`不知道水果在哪一行，怎麼學都是 ${pct}%，跟站著不動一樣。`);
      else if (y) out.say(`看不到自己，還有 ${pct}%：它先撞牆，再往回數步。`);
      else out.say(`只知道水果在哪一行，剩 ${pct}%：只會往兩邊的牆靠。`);
    };
  },
});
