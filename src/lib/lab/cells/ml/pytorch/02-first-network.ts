import { clamp, damp, sound } from '@/lib/kit';
import { INK, mix } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { cut, facets, height, type Facet } from '@/lib/lab/pytorch/facets';
import { giveBack } from '@/lib/lab/pytorch/handoff';
import { Mlp } from '@/lib/lab/pytorch/mlp';
import { MOONS, MOON_Y } from '@/lib/lab/pytorch/moons';

/** 資料住的那塊平面 */
const X = [-1.6, 2.6] as const;
const Y = [-1.25, 1.75] as const;
const RECT = [X[0], Y[0], X[1], Y[0], X[1], Y[1], X[0], Y[1]];
const MID = [(X[0] + X[1]) / 2, (Y[0] + Y[1]) / 2] as const;
const EPOCHS = 200;
const LR = 0.05;
/**
 * 用哪一組初始值。0 是 notebook 那組；只有 2 個神經元時，那組剛好整層的 ReLU 都是 0、學不回來，只對 50%。
 * 換 12 組有 9 組在 84.7～87.3%，所以改用有學起來的 1（pytorch.test.ts 有數）。
 */
export const seedOf = (n: number) => (n === 2 ? 1 : 0);

export const far = (turn: number) => [Math.sin(turn), Math.cos(turn)] as const;

export interface View {
  /** 由遠到近 */
  sheet: Facet[];
  /** 每個資料點的高度：大於 0 就猜是第 1 類 */
  dots: Float64Array;
  /** 從哪個角度看（弧度） */
  turn: number;
  /** 紙立起來多少，0 是攤在桌上 */
  rise: number;
  accuracy: number;
  params: number;
}

/** 紙的顏色：高過水面的是紙，沉下去的是水裡的紙。邊界就是海岸線 */
const LAND = INK.white;
const SEA = INK.cyan;
const LIGHT = [-0.52, 0.3, 0.8];

/** 桌機的數字排在左邊這一欄、手機的排在上面這一列，紙只在剩下的地方轉，任何角度都不會壓到字 */
export const ROOM = { left: 184, top: 52 };

/** 紙從這個角度看有多大、放在哪裡 */
export function place(w: number, h: number, { sheet, turn, rise }: Pick<View, 'sheet' | 'turn' | 'rise'>) {
  const wide = w >= 600;
  const TILT = wide ? 0.55 : 0.75; // 手機的畫面比較高，多俯視一點
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  let top = 1e-6;
  for (const { poly, plane } of sheet) for (let i = 0; i < poly.length; i += 2) top = Math.max(top, Math.abs(height(plane, poly[i], poly[i + 1])));
  // 只剩一塊斜板時不要立得太陡，不然只看得到邊
  const lift = ((sheet.length > 1 ? 0.85 : 0.55) * rise) / top;
  const spot = (x: number, y: number, z: number) => {
    const [a, b] = [x - MID[0], y - MID[1]];
    return [a * cos - b * sin, -(a * sin + b * cos) * TILT - z * lift] as const;
  };

  // 量整張紙多大，剛好塞進畫面
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const { poly, plane } of sheet) {
    for (let i = 0; i < poly.length; i += 2) {
      const [a, b] = spot(poly[i], poly[i + 1], height(plane, poly[i], poly[i + 1]));
      [x0, x1, y0, y1] = [Math.min(x0, a), Math.max(x1, a), Math.min(y0, b), Math.max(y1, b)];
    }
  }
  const [left, head] = wide ? [ROOM.left, 0] : [0, ROOM.top];
  const [W, H] = [w - left, h - head];
  const s = Math.min((W - 12) / (x1 - x0), (H - 12) / (y1 - y0), W / 4.4);
  const ox = left + W / 2 - ((x0 + x1) / 2) * s;
  const oy = head + H / 2 - ((y0 + y1) / 2) * s;
  const put = (x: number, y: number, z: number) => {
    const [a, b] = spot(x, y, z);
    return [ox + a * s, oy + b * s] as const;
  };
  return { put, lift, box: { left: ox + x0 * s, right: ox + x1 * s, top: oy + y0 * s, bottom: oy + y1 * s } };
}

export function draw(ctx: Ctx, w: number, h: number, view: View) {
  const { sheet, dots, turn, accuracy, params } = view;
  const wide = w >= 600;
  const { put, lift } = place(w, h, view);
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const lx = LIGHT[0] * cos + LIGHT[1] * sin;
  const ly = -LIGHT[0] * sin + LIGHT[1] * cos;
  ctx.lineJoin = 'round';
  for (const { poly, plane } of sheet) {
    const [gx, gy] = [plane[0] * lift, plane[1] * lift];
    const shade = clamp((-gx * lx - gy * ly + LIGHT[2]) / Math.hypot(gx, gy, 1), 0, 1);
    const sides = cut(poly, plane);
    for (const [k, piece] of sides.entries()) {
      if (piece.length < 6) continue;
      ctx.beginPath();
      for (let i = 0; i < piece.length; i += 2) {
        const [a, b] = put(piece[i], piece[i + 1], height(plane, piece[i], piece[i + 1]));
        if (i) ctx.lineTo(a, b);
        else ctx.moveTo(a, b);
      }
      ctx.closePath();
      ctx.fillStyle = k ? mix(INK.bg, SEA, 0.08 + 0.72 * shade ** 2) : mix(INK.bg, LAND, 0.22 + 0.78 * shade ** 2);
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.stroke();
      // 摺痕
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = INK.well;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  const r = wide ? 3.4 : 2.5;
  for (let i = 0; i < dots.length; i++) {
    const right = dots[i] > 0 === (MOON_Y[i] === 1);
    const [a, b] = put(MOONS[i * 2], MOONS[i * 2 + 1], dots[i]);
    ctx.beginPath();
    ctx.arc(a, b, right ? r : r * 1.35, 0, Math.PI * 2);
    ctx.fillStyle = right ? (MOON_Y[i] ? INK.bg : INK.white) : INK.red;
    ctx.fill();
    ctx.strokeStyle = right && MOON_Y[i] ? INK.white : INK.well;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const plain = sheet.length === 1;
  const big = wide ? 34 : 21;
  const small = wide ? 14 : 12;
  const tag = (x: number, y: number, align: CanvasTextAlign, value: string, label: string) => {
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 ${big}px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(value, x, y + big);
    ctx.font = `${small}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(label, x, y + big + small + 8);
  };
  tag(0, 0, 'left', `${(accuracy * 100).toFixed(1)}%`, '分對的點');
  const how = `${params.toLocaleString()} 個參數${plain ? '，攤平了' : '摺出來的'}`;
  if (wide) tag(0, 84, 'left', `${sheet.length} 塊`, how);
  else tag(w, 0, 'right', `${sheet.length} 塊`, how);
}

export default defineCell({
  ask: '拿掉 ReLU，還剩下什麼？',
  invite: '把兩個 `torch.relu` 都點掉，看這張紙怎麼了。',
  code: `
    self.fc1 = nn.Linear(2, [[n]])
    self.fc2 = nn.Linear([[n]], [[n]])  # 隱藏 → 隱藏
    self.fc3 = nn.Linear([[n]], 2)

    def forward(self, x):
        x = [[r1|torch.relu(]]self.fc1(x)[[r1|)]]
        x = [[r2|torch.relu(]]self.fc2(x)[[r2|)]]
        return self.fc3(x)
  `,
  params: {
    n: num(16, { values: [2, 4, 8, 16, 32], label: '隱藏層有幾個神經元' }),
    r1: snip(true, { label: '第一層的 ReLU' }),
    r2: snip(true, { label: '第二層的 ReLU' }),
  },
  height: 340,
  demo: [
    { set: 'r2', to: false, hold: 1300 },
    { set: 'r1', to: false, hold: 2000 },
  ],
  note: '每改一次，就在你的瀏覽器裡重新訓練 200 輪（怎麼訓練是下一堂的事）。紙的高度是兩類分數的差：露出來的猜深色點，沉下去的猜淺色點，紅的是猜錯的。用滑鼠拖著紙可以轉。',
  leaves: '它為什麼剛好摺在對的地方？是誰教它的？',

  run(out) {
    giveBack(out, { r1: true, r2: true });
    let net = new Mlp([2, 16, 16, 2], seedOf(16));
    let epoch = 0;
    let turn = 0.38;
    let rise = out.reduced ? 1 : 0.2;
    let clock = 0;
    let held = false;
    let view: View;
    const look = () => {
      const z = net.forward(MOONS);
      const dots = Float64Array.from(MOON_Y, (_, i) => z[i * 2 + 1] - z[i * 2]);
      const right = dots.reduce((n, d, i) => n + (d > 0 === (MOON_Y[i] === 1) ? 1 : 0), 0);
      view = { sheet: facets(net, RECT, far(turn)), dots, turn, rise, accuracy: right / dots.length, params: net.params };
    };
    const train = (rounds: number) => {
      for (; rounds > 0 && epoch < EPOCHS; rounds--, epoch++) {
        net.zeroGrad();
        net.loss(MOONS, MOON_Y);
        net.backward();
        net.step(LR);
      }
    };
    look();
    const stage = out.canvas({ height: [250, 340], label: '神經網路摺出來的紙' }, (ctx, w, h) => draw(ctx, w, h, { ...view, turn, rise }));

    out.loop((dt) => {
      if (epoch < EPOCHS) {
        const from = performance.now();
        // 慢的電腦就分多幾幀練，不要卡住畫面
        for (let i = 0; i < 3 && performance.now() - from < 9; i++) train(1);
        if (epoch === EPOCHS) finish();
      }
      rise = damp(rise, 1, 5, dt);
      if (!held && !out.reduced) {
        clock += dt;
        turn += Math.cos(clock * 0.5) * 0.06 * dt;
      }
      look();
      // 練完再晃一下子就停，不要一直佔著電腦
      if (epoch === EPOCHS && rise > 0.999 && !held && (out.reduced || clock > 9)) return false;
    });
    stage.drag({
      // 手機留給捲頁
      start: (p) => p.event.pointerType === 'mouse' && (held = true),
      move: (p) => (turn = clamp(turn - p.dx * 0.006, -1.2, 1.5)),
      end: () => ((held = false), (clock = 0)),
    });

    const finish = () => {
      look();
      const { n, r1, r2 } = out.values;
      const [score, pieces] = [`${(view.accuracy * 100).toFixed(1)}%`, view.sheet.length];
      stage.label = `${pieces} 塊平面拼成的紙，分對 ${score} 的點`;
      if (!r1 && !r2) out.say(`${net.params.toLocaleString()} 個參數攤平成一塊斜板，邊界只剩直線，停在 ${score}。`);
      else if (!r1 || !r2) out.say(`還有一層 ReLU，紙就還有摺痕：${pieces} 塊，${score}。再點掉一個。`);
      else if (n <= 4) out.say(`${n} 個神經元摺不了幾下，只有 ${pieces} 塊，分對 ${score}。`);
      else out.say(`摺成 ${pieces} 塊，每一塊都還是平的，接起來就彎過去了。`);
    };

    return ({ n, r1, r2 }, changed) => {
      net = new Mlp([2, n, n, 2], seedOf(n), [r1, r2]);
      epoch = 0;
      clock = 0;
      rise = out.reduced ? 1 : 0.25;
      if (out.reduced) train(EPOCHS);
      look();
      if (epoch === EPOCHS) finish();
      if (!out.thumb && changed.length === 1 && changed[0] !== 'n') sound.noise({ release: 0.22, gain: 0.12, filter: { type: 'bandpass', freq: 2600, to: 900, q: 0.8 }, id: 'paper' });
    };
  },
});
