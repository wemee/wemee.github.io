/** 第 2 課第二幕：連出十個正面之後，差距不會補回來，只是被沖淡 */
import { createRng, damp, reducedMotion, sound } from '@/lib/kit';
import { PENS, brush, createPaper, num, reveal, sfx, write, type Pt } from '@/lib/math/paper';
import { BEAT, ending, toss, worlds } from './lln-clt';
import { widest } from './lln-cltArt';

const START = 10;
/** 再丟幾次 */
export const MORE = 1000;
/** 平常看得到的範圍（多幾個），走出去就一次放寬 STEP */
const TOP = 80;
const LOW = -60;
const STEP = 20;
/** 平行時空有幾個、紙上畫幾條 */
const WORLDS = 10000;
const DRAWN = 1000;

export function mountCoin(): void {
  const rng = createRng();
  const coin = document.querySelector<HTMLButtonElement>('#toss')!;
  const leap = document.querySelector<HTMLButtonElement>('#worlds')!;
  const face = coin.querySelector('canvas')!;
  /** 第 i 次之後，正面比反面多幾個 */
  let walk = [START];
  /** 丟完的每一次，留在紙上 */
  let old: number[][] = [];
  /** 每 BEAT 次一個點 */
  let fan: Int16Array[] = [];
  /** 全部的平均，走到哪都差不多是 10 */
  let middle: ArrayLike<number> = [];
  let fanTo = 0;
  let holding = false;
  let held = 0;
  let owed = 0;
  let spin = 0;
  let heads = true;
  let shown = 1;

  const paper = createPaper('#coin', {
    grid: 'dots',
    view: { x: [-10, MORE], y: [LOW, TOP], free: true },
    pad: { top: 96, bottom: 34, left: 16, right: 16 },
    label: '一條彎彎曲曲的線，記錄丟銅板時正面比反面多幾個；上面一條長條是正面佔的比例',
    draw,
  });
  const small = () => paper.w < 600;
  /** 手機兩邊的空白窄，不寫「個」 */
  const many = (v: number) => `${v < 0 ? '少' : '多'} ${num(Math.abs(v), 1)}${small() ? '' : ' 個'}`;
  const sizes = () => (small() ? { size: 15, now: 16, edge: 7 } : { size: 19, now: 22, edge: 16 });
  /** 字離線多遠：左邊、右邊（右邊線頭有一顆紅點） */
  const BEFORE = 8;
  const AFTER = 13;
  // 字全部寫在左右兩邊的空白裡：線只在中間走，怎麼亂走都不會被字切斷。
  // 空白照會出現的最長那句量，連運氣最怪的那次也不會被紙邊切掉
  const inset = () => {
    const { size, now, edge } = sizes();
    const g = paper.g;
    const left = edge + widest(g, size, ['一樣多', many(START)]) + BEFORE;
    const right = edge + Math.max(widest(g, size, [mean(), many(10.8)]), widest(g, now, [many(-188)])) + AFTER;
    paper.pad = { ...paper.pad, left, right };
    paper.refit();
  };
  const mean = () => (small() ? '平均' : '一萬條平均');

  let [low, top] = [LOW, TOP];
  /** 這條線走到紙外了：看得遠一點 */
  function chase(at: number): void {
    if (at > low + 5 && at < top - 5) return;
    if (at >= top - 5) top += STEP;
    else low -= STEP;
    paper.look({ x: [-10, MORE], y: [low, top], free: true });
  }

  /* 一千條線畫過就留著，每一幀只補新的那一小段 */
  const layer = document.createElement('canvas');
  let layered = '';
  let painted = 0;

  function paintFan(): void {
    const p = paper;
    const g = layer.getContext('2d')!;
    const trail = (at: (i: number) => number, from: number, to: number) => {
      g.beginPath();
      for (let i = from; i <= to; i += BEAT) g.lineTo(...p.px([i, at(i)]));
      g.stroke();
    };
    const key = [p.canvas.width, p.canvas.height, p.ox, p.ux, low, top, old.length, fan.length].join();
    const fresh = key !== layered;
    if (fresh) {
      layered = key;
      painted = 0;
      layer.width = p.canvas.width;
      layer.height = p.canvas.height;
    }
    g.setTransform(p.g.getTransform());
    g.lineJoin = 'round';
    if (fresh) {
      g.strokeStyle = PENS.ink.color;
      g.globalAlpha = 0.28;
      g.lineWidth = 1.2;
      for (const w of old) trail((i) => w[i], 0, MORE);
    }
    const to = Math.floor(fanTo / BEAT) * BEAT;
    if (fan.length && to > painted) {
      g.strokeStyle = PENS.print.color;
      g.globalAlpha = 0.07;
      g.lineWidth = 1.3;
      for (const w of fan) trail((i) => w[i / BEAT], painted, to);
      painted = to;
    }
    p.g.save();
    // 一千條裡總有幾條走很遠，不要畫到上面的長條
    p.g.beginPath();
    p.g.rect(0, p.pad.top!, p.w, p.h);
    p.g.clip();
    p.g.setTransform(1, 0, 0, 1, 0, 0);
    p.g.drawImage(layer, 0, 0);
    p.g.restore();
  }

  function draw(p: typeof paper): void {
    const mini = small();
    const { size, now } = sizes();
    const [x0, base] = p.px([0, 0]);
    const [x1] = p.px([MORE, 0]);
    // 兩條參考線，名字寫在線頭的左邊
    p.line([-10, 0], [MORE, 0], { pen: 'ink', width: 2, seed: 1 });
    p.line([0, START], [MORE, START], { pen: 'red', width: 2, dash: [8, 7], seed: 2 });
    const edge = p.px([-10, 0])[0] - BEFORE;
    write(p.g, many(START), edge, Math.min(p.px([0, START])[1], base - size * 1.1), { pen: 'red', size, align: 'right' });
    write(p.g, '一樣多', edge, base, { pen: 'pencil', size, align: 'right' });
    paintFan();
    // 一開始那十個正面
    p.line([-10, 0], [0, START], { pen: 'red', width: 4, seed: 3, taper: 0 });
    const line: Pt[] = [];
    const n = walk.length - 1;
    const skip = Math.max(Math.floor(MORE / Math.max(x1 - x0, 1)), 1);
    for (let i = 0; i <= n; i += skip) line.push(p.px([i, walk[i]]));
    line.push(p.px([n, walk[n]]));
    if (n) brush(p.g, line, 'ink', { width: 2.6, wobble: 0, seed: 4, taper: 0 });
    p.dot([n, walk[n]], { pen: 'red', r: 6 });
    if (fan.length) {
      const dots = Array.from({ length: Math.floor(fanTo / BEAT) + 1 }, (_, k): Pt => p.px([k * BEAT, middle[k]]));
      brush(p.g, dots, 'red', { width: 3.4, wobble: 0, seed: 9, taper: 0 });
      if (fanTo >= MORE) {
        const y = p.px([0, START])[1];
        write(p.g, mean(), x1 + AFTER, y - size * 0.65, { pen: 'red', size });
        write(p.g, many(middle[MORE / BEAT]), x1 + AFTER, y + size * 0.65, { pen: 'red', size });
      }
    } else if (n) {
      // 現在多幾個：跟著線頭上下，可是待在右邊的空白裡
      const diff = walk[n];
      const y = Math.min(Math.max(p.px([0, diff])[1], p.pad.top! + size), p.h - (mini ? 74 : 80));
      if (n < MORE) p.ink([[p.px([n, 0])[0] + 10, y], [x1 + 4, y]], { pen: 'pencil', width: 1.4, dash: [2, 7], seed: 8, taper: 0 });
      write(p.g, many(diff), x1 + AFTER, y, { pen: 'red', size: now });
    }

    // 上面的長條：同一串銅板，換成比例
    const y = mini ? 40 : 34;
    const h = mini ? 26 : 32;
    const left = 16;
    const right = p.w - 16;
    const cut = left + (right - left) * shown;
    p.fillPx([[left, y], [cut, y], [cut, y + h], [left, y + h]], 'ink', { seed: 5, alpha: 1.4 });
    const box: Pt[] = [[left, y], [right, y], [right, y + h], [left, y + h]];
    box.forEach((v, i) => p.ink([v, box[(i + 1) % 4]], { width: 2.2, seed: 6 + i, taper: 0 }));
    p.ink([[cut, y - 3], [cut, y + h + 3]], { pen: 'red', width: 3.5, seed: 11, taper: 0 });
    const mid = (left + right) / 2;
    p.ink([[mid, y - 8], [mid, y + h + 8]], { pen: 'pencil', width: 1.8, seed: 12, dash: [5, 4] });
    write(p.g, '一半', mid, y + h + 18, { pen: 'pencil', size: mini ? 15 : 17, align: 'center' });
    write(p.g, `正面 ${num(shown * 100, 1)}%`, left, y - 15, { pen: 'ink', size: size + 2 });
    write(p.g, `總共 ${START + n} 個`, right, y - 15, { pen: 'pencil', size, align: 'right' });
  }

  /* -------------------------------------------- 丟 */

  const endNote = document.querySelector('[data-end]')!;
  const share = () => {
    const n = walk.length - 1 + START;
    return (n + walk[walk.length - 1]) / 2 / n;
  };

  function one(): void {
    const now = walk[walk.length - 1];
    const next = toss(rng, now);
    heads = next > now;
    walk.push(next);
    chase(next);
    endNote.textContent = walk.length > MORE ? ending(next) : '';
    sound.tone({ freq: heads ? 1900 : 1500, type: 'triangle', attack: 0.001, release: 0.07, gain: 0.06, id: 'coin', gap: 55 });
  }

  let running = false;
  function run(): void {
    if (running) return;
    running = true;
    paper.play((dt) => {
      if (holding && walk.length <= MORE) {
        held += dt;
        owed += dt * Math.min(5 + held * held * 60, 420);
        for (; owed >= 1 && walk.length <= MORE; owed--) one();
        spin += dt * Math.min(12 + held * 14, 40);
      } else spin = damp(spin, Math.round(spin / Math.PI) * Math.PI, 14, dt);
      shown = damp(shown, share(), 14, dt);
      if (fan.length && fanTo < MORE) {
        fanTo = Math.min(fanTo + dt * MORE * 0.62, MORE);
        if (fanTo >= MORE) reveal('fan');
      }
      show();
      if (walk.length > 300) reveal('ratio');
      const still = !holding && Math.abs(shown - share()) < 1e-4 && (!fan.length || fanTo >= MORE) && Math.abs(Math.sin(spin)) < 0.02;
      if (still) return (running = false);
    });
  }

  function show(): void {
    const label = coin.querySelector('span')!;
    label.textContent = walk.length > MORE ? '再丟一次' : '按住一直丟';
    // 丟滿了，下一步是看平均
    leap.toggleAttribute('data-next', walk.length > MORE && !fan.length);
    const w = face.clientWidth;
    if (!w) return;
    if (face.width !== w * 2) face.width = face.height = w * 2;
    const g = face.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, w, w);
    g.translate(w / 2, w / 2);
    const flat = Math.max(Math.abs(Math.cos(spin)), 0.08);
    g.scale(1, flat);
    const r = w * 0.45;
    g.fillStyle = '#ffc61a';
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
    const ring = (q: number, width: number) => brush(g, Array.from({ length: 41 }, (_, i): Pt => [Math.cos((i / 40) * 6.2832) * q, Math.sin((i / 40) * 6.2832) * q]), 'ink', { width, seed: 3, taper: 0, wobble: 0.5 });
    ring(r, 3);
    ring(r * 0.82, 1.6);
    write(g, heads ? '正' : '反', 0, 2, { size: w * 0.46, align: 'center', halo: false });
  }

  const press = () => {
    paper.touch();
    if (walk.length > MORE) {
      old = [...old.slice(-7), walk];
      layered = '';
      walk = [START];
      heads = true;
      held = 0;
    }
    holding = true;
    owed = 1;
    held = 0;
    if (reducedMotion()) while (walk.length <= MORE) one();
    run();
  };
  const release = () => (holding = false);
  coin.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    coin.setPointerCapture(e.pointerId);
    press();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) coin.addEventListener(type, release);
  coin.addEventListener('contextmenu', (e) => e.preventDefault());
  coin.addEventListener('keydown', (e) => {
    if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return e.key === ' ' ? e.preventDefault() : undefined;
    e.preventDefault();
    press();
  });
  coin.addEventListener('keyup', release);
  coin.addEventListener('blur', release);

  leap.addEventListener('click', () => {
    paper.touch();
    ({ lines: fan, middle } = worlds(rng, WORLDS, MORE, START, DRAWN));
    layered = '';
    fanTo = 0;
    if (reducedMotion()) fanTo = MORE;
    sfx.flip();
    run();
  });

  new ResizeObserver(inset).observe(paper.el);
  // 手寫字體載好，字寬就不一樣了
  document.fonts?.addEventListener('loadingdone', inset);
  inset();
  document.fonts?.load("30px Iansui", '正反').then(show, () => {});
  show();
  // 先演：自己慢慢丟一小段
  let next = 0.6;
  paper.attract((t) => {
    if (t < next || walk.length > 60) return;
    next = t + 0.12;
    one();
    spin += 1.1;
    shown = share();
    show();
  });
}
