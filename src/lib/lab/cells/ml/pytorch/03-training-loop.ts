import { clamp, damp, sound } from '@/lib/kit';
import { INK, rampRGB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { axes, bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { BACKWARD, FORWARD } from '@/lib/lab/pytorch/flow';
import { GOOD } from '@/lib/lab/pytorch/good';
import { giveBack, touched } from '@/lib/lab/pytorch/handoff';
import { Mlp } from '@/lib/lab/pytorch/mlp';
import { MOONS, MOON_Y } from '@/lib/lab/pytorch/moons';

const EPOCHS = 200;
/** 拿掉哪幾拍 */
export interface Beats {
  zero: boolean;
  back: boolean;
  step: boolean;
  lr: number;
}

/** 訓練迴圈拆成四拍，一拍做一件事，跟程式碼的四行一樣 */
export function loop({ zero, back, step, lr }: Beats) {
  const net = new Mlp([2, 16, 16, 2], 0);
  const losses: number[] = [];
  // zero_grad() 會把 .grad 設回 None；是 None 的參數，step() 直接跳過
  let has = false;
  return {
    net,
    losses,
    beat: [
      () => zero && (net.zeroGrad(), (has = false)),
      () => losses.push(net.loss(MOONS, MOON_Y)),
      () => back && (net.backward(), (has = true)),
      () => step && has && net.step(lr),
    ],
  };
}

export function run(beats: Beats) {
  const it = loop(beats);
  for (let e = 0; e < EPOCHS; e++) for (const beat of it.beat) beat();
  return it;
}

/** 跑完兩百圈的結論。每一種組合都在 pytorch.test.ts 對過數字 */
export function verdict({ zero, back, step, lr }: Beats, losses: number[], accuracy: number): string {
  const [last, worst] = [losses.at(-1)!, Math.max(...losses)];
  if (!back) return '沒有人倒推，就沒有梯度。轉了兩百圈，一步也沒走。';
  if (!step) return `梯度算好了，沒有人照著走。loss 兩百圈都是 ${last.toFixed(3)}。`;
  if (!zero && worst < 1) return `步子才 ${lr}，舊梯度還來不及闖禍，走到 ${last.toFixed(2)}。把 \`lr\` 調大就現形。`;
  if (!zero) return `舊梯度一圈一圈疊上去，它煞不住車，loss 衝到 ${worst.toFixed(1)}，只對 ${(accuracy * 100).toFixed(0)}%。`;
  if (lr === 0.05) return `兩百圈，loss 從 ${losses[0].toFixed(2)} 掉到 ${last.toFixed(2)}，分對 ${(accuracy * 100).toFixed(1)}%。`;
  if (lr < 0.05) return last > 0.1 ? `步子變小，走了兩百圈才到 ${last.toFixed(2)}，還在半路上。` : `步子小一點，走得慢一點，最後也到了 ${last.toFixed(2)}。`;
  return worst > 1 ? `一步跨 ${lr} 太大，loss 衝到 ${worst.toFixed(1)}，最後停在 ${last.toFixed(2)}。` : `一步跨 ${lr}，中間抖了幾下，還是走到 ${last.toFixed(2)}。`;
}

/** 第幾圈要轉多久：前幾圈慢到聽得出四拍，後面一路加快 */
const lap = (epoch: number) => Math.max(0.021, 0.95 * 0.68 ** epoch);

const GRID = 34;
const FINE = 4;
const SPAN = { x: [-1.7, 2.7], y: [-1.95, 2.45] } as const;
const CELLS = Float64Array.from({ length: GRID * GRID * 2 }, (_, i) => {
  const k = i >> 1;
  const [r, c] = [Math.floor(k / GRID), k % GRID];
  return i % 2 ? SPAN.y[1] - ((r + 0.5) / GRID) * (SPAN.y[1] - SPAN.y[0]) : SPAN.x[0] + ((c + 0.5) / GRID) * (SPAN.x[1] - SPAN.x[0]);
});

export interface View {
  on: boolean[];
  /** 這一圈走到哪（0～4） */
  phase: number;
  /** 四顆鼓墊各亮多少 */
  glow: number[];
  losses: number[];
  /** 四拍都在的那條，拿來比 */
  ghost: number[];
  net: Mlp;
  accuracy: number;
  /** 縱軸的頂 */
  top: number;
}

const NAMES = ['清', '算', '推', '走'];
/** 每一拍的顏色：往前是藍，往回是橘 */
const COLOR = [INK.cyan, FORWARD, BACKWARD, INK.green];

/** 鼓墊圍成的圓排在哪。EDGE 是一顆鼓墊敲亮時最外緣離圓心多遠（變大 4、框線一半 1），四顆都要留得下 */
const GROW = 4;
export function ring(w: number, h: number) {
  const wide = w >= 600;
  const pad = wide ? 21 : 17;
  const edge = pad + GROW + 1;
  const R = wide ? Math.min(h / 2 - edge, 140) : 66;
  return { wide, pad, edge, R, cx: R + edge, cy: wide ? h / 2 : R + edge };
}

export function draw(ctx: Ctx, w: number, h: number, { on, phase, glow, losses, ghost, net, accuracy, top }: View) {
  const { wide, pad, edge, R, cx, cy } = ring(w, h);
  const spot = (t: number) => {
    const a = (t / 4) * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(a) * R, cy + Math.sin(a) * R, a] as const;
  };

  // 中間：網路現在怎麼分這塊平面
  const inner = R - pad - (wide ? 7 : 3);
  const z = net.forward(CELLS);
  const gap = (r: number, c: number) => {
    const i = (clamp(r, 0, GRID - 1) * GRID + clamp(c, 0, GRID - 1)) * 2;
    return z[i] - z[i + 1];
  };
  // 先把分數補滿中間的格子，再換成機率：先換再補，邊界會變成鋸齒
  const tile = bitmap(GRID * FINE, GRID * FINE, (r, c) => {
    const [y, x] = [(r + 0.5) / FINE - 0.5, (c + 0.5) / FINE - 0.5];
    const [j, k] = [Math.floor(y), Math.floor(x)];
    const across = (at: number) => gap(at, k) + (gap(at, k + 1) - gap(at, k)) * (x - k);
    const p = 1 / (1 + Math.exp(clamp(across(j) + (across(j + 1) - across(j)) * (y - j), -30, 30)));
    return rampRGB('tide', 0.12 + p * 0.8);
  });
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, inner, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(tile, cx - inner, cy - inner, inner * 2, inner * 2);
  for (let i = 0; i < MOON_Y.length; i++) {
    const x = cx + ((MOONS[i * 2] - 0.5) / 2.2) * inner;
    const y = cy - ((MOONS[i * 2 + 1] - 0.25) / 2.2) * inner;
    ctx.beginPath();
    ctx.arc(x, y, wide ? 2.4 : 1.5, 0, Math.PI * 2);
    ctx.fillStyle = MOON_Y[i] ? INK.well : INK.white;
    ctx.fill();
    ctx.strokeStyle = MOON_Y[i] ? INK.white : INK.well;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  ctx.restore();

  // 一圈管子，少了哪拍就斷在哪裡
  const arc = (a: number, b: number, color: string, width: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, R, spot(a)[2], spot(b)[2]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  arc(0, 4, INK.line, 11);
  arc(0, 4, INK.well, 8);
  // 走到哪一段就是哪一段的顏色
  const at = Math.floor(phase) % 4;
  const tail = Math.max(phase - 0.75, 0);
  for (let i = 0; i < 12; i++) {
    const a = tail + ((phase - tail) * i) / 12;
    const b = tail + ((phase - tail) * (i + 1)) / 12;
    ctx.globalAlpha = ((i + 1) / 12) ** 1.6;
    const k = Math.floor(a) % 4;
    if (on[k]) arc(a, b, COLOR[k], 6);
  }
  ctx.globalAlpha = 1;
  if (on[at]) {
    const [x, y] = spot(phase);
    ctx.fillStyle = COLOR[at];
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  NAMES.forEach((name, i) => {
    const [x, y] = spot(i);
    const r = pad + (on[i] ? glow[i] * GROW : 0);
    ctx.beginPath();
    ctx.arc(x, y, r + 3, 0, Math.PI * 2);
    ctx.fillStyle = INK.bg;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = INK.raise;
    ctx.fill();
    if (on[i]) {
      ctx.globalAlpha = glow[i];
      ctx.fillStyle = COLOR[i];
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.setLineDash(on[i] ? [] : [4, 4]);
    ctx.strokeStyle = on[i] ? COLOR[i] : INK.faint;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `700 ${wide ? 18 : 15}px ${SANS}`;
    ctx.fillStyle = on[i] ? (glow[i] > 0.5 ? INK.well : INK.white) : INK.dim;
    ctx.fillText(name, x, y + 1);
    if (!on[i]) {
      ctx.strokeStyle = INK.red;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x - r * 0.75, y + r * 0.75);
      ctx.lineTo(x + r * 0.75, y - r * 0.75);
      ctx.stroke();
    }
  });

  // loss 曲線
  const left = wide ? cx + R + edge + 22 : 0;
  const above = wide ? 0 : cy + R + edge + 5;
  const ax = axes(ctx, {
    box: [left, above, w - left - 10, h - above],
    x: [0, EPOCHS],
    y: [0, wide ? top * 1.2 : top], // 右上角要放數字
    xlabel: wide ? 'epoch' : undefined,
    xticks: wide ? undefined : [0, 50, 100, 150, 200],
    ylabel: 'loss',
  });
  const steps = (a: number[]) => a.map((_, i) => i);
  if (ghost.length) ax.line(steps(ghost), ghost, { color: INK.faint, width: 2, dash: [5, 5] });
  ax.line(steps(losses), losses, { color: FORWARD, width: 2.5 });
  const now = losses.at(-1);
  if (now !== undefined) ax.scatter([losses.length - 1], [Math.min(now, top)], { color: FORWARD, r: 5 });

  const facts: [string, string][] = [
    ['epoch', String(losses.length)],
    ['loss', now === undefined ? '－' : now.toFixed(3)],
    ['分對', `${(accuracy * 100).toFixed(1)}%`],
  ];
  if (wide) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    facts.reverse().forEach(([label, value], i) => {
      const x = w - 8 - i * 108;
      ctx.font = `700 22px ${MONO}`;
      ctx.fillStyle = INK.white;
      ctx.fillText(value, x, 30);
      ctx.font = `13px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(label, x, 49);
    });
  } else {
    const x = cx + R + edge + 16;
    facts.forEach(([label, value], i) => {
      const y = cy - R + 10 + i * 46;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `13px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(label, x, y);
      ctx.font = `700 21px ${MONO}`;
      ctx.fillStyle = INK.white;
      ctx.textAlign = 'right';
      ctx.fillText(value, w - 4, y);
    });
  }
}

export default defineCell({
  ask: '四拍少一拍，會怎樣？',
  invite: '點掉 `optimizer.zero_grad()`，看 loss 那條線。',
  code: `
    optimizer = torch.optim.Adam(model.parameters(), lr=[[lr]])

    for epoch in range(200):
        [[zero|optimizer.zero_grad()]]  # 清：倒掉上一圈的梯度

        loss = criterion(model(X), y)  # 算：往前算，看錯多少
        [[back|loss.backward()]]  # 推：倒著算梯度

        [[step|optimizer.step()]]  # 走：照梯度挪一步
  `,
  params: {
    lr: num(0.05, { values: [0.001, 0.01, 0.05, 0.2, 1], label: '學習率，一步跨多大', digits: 3, show: (v) => String(v) }),
    zero: snip(true, { label: '每圈先把舊梯度清掉' }),
    back: snip(true, { label: '反向傳播' }),
    step: snip(true, { label: '更新參數' }),
  },
  height: 340,
  demo: [{ set: 'zero', to: false, ms: 300, hold: 5200 }],
  note: '真的在你的瀏覽器裡訓練同一份資料、同樣 354 個參數。虛線是四拍都在的那一次。打開聲音，loss 是有音高的：越低越好。',
  leaves: '點分得開了，那圖片呢？網路眼裡的一張圖長什麼樣子？',

  run(out) {
    giveBack(out, { zero: true });
    let it = loop(out.values);
    let phase = 0;
    let accuracy = 0.5;
    let top = 0.8;
    let finished = false;
    const glow = [0, 0, 0, 0];
    const whole = () => out.values.zero && out.values.back && out.values.step && out.values.lr === 0.05;
    const view = (): View => ({
      on: [out.values.zero, true, out.values.back, out.values.step],
      phase,
      glow,
      losses: it.losses,
      ghost: whole() ? [] : GOOD,
      net: it.net,
      accuracy,
      top,
    });
    const stage = out.canvas({ height: [270, 340], label: 'loss 曲線' }, (ctx, w, h) => draw(ctx, w, h, view()));

    const voice = [
      () => sound.noise({ release: 0.05, gain: 0.1, filter: { type: 'highpass', freq: 6500 }, id: 'beat0', gap: 150 }),
      () => {
        const loss = it.losses.at(-1)!;
        sound.tone({ freq: 220 * (Math.max(loss, 0.02) / 0.03) ** 0.35, type: 'triangle', release: 0.16, gain: 0.16, id: 'beat1', gap: 70 });
      },
      () => sound.sweep(620, 210, 0.13, { type: 'sine', gain: 0.1, id: 'beat2', gap: 150 }),
      () => sound.thud({ freq: 95, gain: 0.32, release: 0.12, id: 'beat3', gap: 150 }),
    ];
    const done = () => it.losses.length >= EPOCHS && phase >= 4;
    /** 敲第 i 拍 */
    const hit = (i: number, loud: boolean) => {
      it.beat[i]();
      if (!view().on[i]) return;
      glow[i] = 1;
      if (loud && touched(out)) voice[i]();
    };
    const conclude = () => {
      out.say(verdict(out.values, it.losses, accuracy));
      stage.label = `loss 曲線，從 ${it.losses[0].toFixed(2)} 走到 ${it.losses.at(-1)!.toFixed(2)}`;
    };

    out.loop((dt) => {
      for (let i = 0; i < 4; i++) glow[i] = damp(glow[i], 0, 9, dt);
      let left = dt;
      const from = performance.now();
      while (left > 0 && !done()) {
        const e = it.losses.length;
        // 第一拍之後這圈的 loss 就記下來了，圈數要用這圈開始時的
        const speed = 4 / lap(phase >= 2 ? e - 1 : e);
        const next = Math.floor(phase + 1e-9) + 1;
        const need = (next - phase) / speed;
        if (need > left) {
          phase += left * speed;
          break;
        }
        left -= need;
        phase = next;
        if (next === 4 && it.losses.length < EPOCHS) phase = 0;
        if (phase < 4) hit(phase, true);
        // 慢的電腦：這一幀先到這裡
        if (performance.now() - from > 10) break;
      }
      accuracy = it.net.accuracy(MOONS, MOON_Y);
      top = damp(top, Math.max(0.8, ...it.losses) * 1.08, 8, dt);
      if (done() && !finished) {
        finished = true;
        conclude();
      }
      if (done() && glow.every((g) => g < 0.01)) return false;
    });
    return (v) => {
      it = loop(v);
      phase = 0;
      finished = false;
      if (out.reduced) {
        it = run(v);
        phase = 4;
        top = Math.max(0.8, ...it.losses) * 1.08;
        accuracy = it.net.accuracy(MOONS, MOON_Y);
        finished = true;
        return conclude();
      }
      hit(0, true);
      const gone = [!v.zero, !v.back, !v.step].filter(Boolean).length;
      out.say(gone ? '少了一拍，重新轉一次。先聽前幾圈，再看那條線。' : '重新轉一次。先聽前幾圈的四拍，後面會越轉越快。');
    };
  },
});
