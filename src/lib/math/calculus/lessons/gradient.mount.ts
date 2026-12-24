/** 第 6 課的接線：霧裡伸腳試、散霧、丟斗笠、調步子、撒一把人。地形在 gradient.ts，畫在 gradient.draw.ts */
import { clamp, createRng, damp, debug, ease, reducedMotion, sound } from '@/lib/kit';
import { YELLOW, createPaper, litPart, num, quiz, reveal, revealed, sfx, type Paper, type Pt } from '../../paper';
import { ETA, MOST, MOUTH, NOSE, REST, START, STARTS, contour, descend, fell, flatNear, grad, height, inPlace, levelReach, levelStep, onBed, placeOf, slide, slopeAlong, steep, stuck, verdict, type Flat, type Place } from './gradient';
import * as D from './gradient.draw';

/** 一步最多跨多遠；比這短就當作腳縮回來 */
const REACH = 0.62;
const TINY = 0.13;
/** 走到谷底之後站多久，霧才散（秒） */
const CALM = 1.5;

const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const TAU = Math.PI * 2;

export function mountGradient(stage: HTMLElement): void {
  const $ = <T extends HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const [fogButton, crowdButton] = [$<HTMLButtonElement>('[data-fog]'), $<HTMLButtonElement>('[data-crowd]')];
  const test = quiz();
  const still = reducedMotion();
  const small = () => stage.clientWidth < 600;
  const hatches = D.hatchAll(small() ? 0.125 : 0.1);

  /* ---------------------------------------------- 狀態 */

  let phase: 'fog' | 'lift' | 'map' = 'fog';
  let pos: Pt = START;
  let round = 0;
  /** 霧裡：伸出去的腳、量到的坡度、走過的地方 */
  let foot: Pt | null = null;
  let aim = NaN;
  let slopes = new Array<number>(D.BINS).fill(NaN);
  let filled = false;
  let seen: Pt[] = [];
  let level = 0;
  /** 上一步往哪裡踩、連續幾次一往下坡就又跨到對面 */
  let last: Pt | null = null;
  let over = 0;
  /** 正在跨的一步 */
  let hop: { from: Pt; to: Pt; t: number; ms: number; done: () => void } | null = null;
  const fog = { k: 1, at: START as Pt, r: 1.45, seen: [] as Pt[], drift: 0 };
  /** 地圖上：照規則走 */
  let path: Pt[] = [];
  let walking = false;
  /** 這一趟從哪裡出發，霧裡、地圖上都算 */
  let from: Pt = START;
  let eta = 0.03;
  let line: { h: number; k: number; hold: number } | null = null;
  let crowd: D.Walker[] = [];
  let crowdClock = 0;
  let tag: { text: string; at: Pt } | null = null;
  let count: { text: string; at: Pt; gap: number }[] = [];
  let showMouth = false;
  /** 到底了，到底幾秒了。霧什麼時候散只看這個，手再去碰什麼都擋不住 */
  let bottom = false;
  let calm = 0;
  let sliding = false;
  let clock = 0;
  /** 等一下要做的事，手一碰就取消 */
  let later = 0;

  /** 手邊的事全部放下，圖上寫的字、紅筆的話都擦掉。每走一次、換一輪都從這裡開始，才不會留著上一次的 */
  function wipe(): void {
    clearTimeout(later);
    [hop, foot, walking] = [null, null, false];
    [tag, line, showMouth, path, count, crowd] = [null, null, false, [], [], []];
    test.say('');
    // 蓋了章還要繼續玩：章讓開，不要壓在斗笠上。得分欄裡那一顆還在
    const stamp = stage.querySelector('.stage-stamp:not(.away)');
    stamp?.classList.add('away');
    if (stamp) setTimeout(() => stamp.remove(), 400);
  }

  /* ---------------------------------------------- 鏡頭 */

  let margin = 0;
  const cam = { x: START[0], y: START[1], s: 0 };
  const pad = () => (small() ? { top: 2, right: 0, bottom: 62, left: 0 } : { top: 0, right: 0, bottom: 0, left: 0 });
  let paper: Paper | undefined;
  const measure = () => {
    const width = document.querySelector('[data-margin]')!.getBoundingClientRect().width;
    margin = width > stage.clientWidth * 0.6 ? 0 : width;
    if (paper) paper.pad = pad();
    base = undefined;
    // 兩顆鈕都在的時候佔多大
    const hidden = crowdButton.hidden;
    crowdButton.hidden = false;
    const [t, s] = [$('.stage-tools').getBoundingClientRect(), stage.getBoundingClientRect()];
    tools = { x: t.x - s.x, y: t.y - s.y, w: t.width, h: t.height };
    crowdButton.hidden = hidden;
    const { w, h } = room();
    const { top } = pad();
    const { s: scale, oy } = D.frame(w, stage.clientHeight, [tools, slip()], hatOf);
    whole = { x: 0, y: (oy - top - h / 2) / scale, s: scale };
  };
  /** 角落的兩顆鈕（px）；霧散之後看整張臉的鏡頭 */
  let tools: D.Rect = { x: 0, y: 0, w: 0, h: 0 };
  let whole = { x: 0, y: 0, s: 1 };
  const room = () => {
    const { top, bottom } = pad();
    return { w: stage.clientWidth - margin, h: stage.clientHeight - top - bottom };
  };
  const aimCam = () => {
    const { w, h } = room();
    const near = Math.min(small() ? 118 : 190, Math.min(w, h) / 3.1);
    return phase === 'fog' ? { x: pos[0], y: pos[1], s: near } : whole;
  };
  const view = () => {
    const { w, h } = room();
    const [a, b] = [w / 2 / cam.s, h / 2 / cam.s];
    return { x: [cam.x - a, cam.x + a], y: [cam.y - b, cam.y + b], free: true } as const;
  };

  /* ---------------------------------------------- 畫 */

  /** 霧散之後整張臉不會再變，畫一次留著 */
  let base: { canvas: HTMLCanvasElement; key: string } | undefined;
  function land(p: Paper): void {
    const scale = clamp((p.ux / 69) ** 0.6, 0.72, 1.8);
    if (phase !== 'map' || fog.k > 0) {
      D.drawHatch(p, hatches, (at) => D.clear(fog, at), scale);
      return D.drawSleeper(p, 1 - fog.k);
    }
    const { canvas } = p.g;
    const key = `${canvas.width} ${canvas.height} ${p.ux.toFixed(2)} ${p.ox.toFixed(1)} ${p.oy.toFixed(1)}`;
    if (base?.key !== key) {
      D.drawHatch(p, hatches, () => 1, scale);
      D.drawSleeper(p, 1);
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [canvas.width, canvas.height];
      copy.getContext('2d')!.drawImage(canvas, 0, 0);
      base = { canvas: copy, key };
      return;
    }
    p.g.save();
    p.g.setTransform(1, 0, 0, 1, 0, 0);
    p.g.drawImage(base.canvas, 0, 0);
    p.g.restore();
  }

  const hatOf = (ux: number) => clamp(ux * 0.155, small() ? 14 : 17, 28);
  const hatSize = (p: Paper) => hatOf(p.ux);
  const dot = () => (small() ? 2.8 : 4);
  const shoe = (p: Paper) => clamp(p.ux * 0.18, small() ? 11 : 14, 34);

  function draw(p: Paper): void {
    land(p);
    if (line) D.drawContour(p, contour(line.h), Math.min(line.k, 1));
    if (crowd.length) D.drawCrowd(p, crowd, dot());
    if (phase !== 'fog') D.drawZzz(p, clock, 1 - fog.k);
    if (path.length > 1) D.drawPrints(p, path, shoe(p));
    D.drawFog(p, fog);
    if (phase === 'fog') blow(p);

    if (phase === 'fog' && !hop) D.drawRing(p, pos, slopes);
    const t = term(p);
    arrows(p, t);
    // 示範伸出來的腳，公式要講話的時候先收起來
    const out = t && !started ? null : foot;
    if (out) D.drawLeg(p, pos, out, shoe(p), { fill: hat.held ? YELLOW : undefined });
    const up = hop ? Math.sin(Math.PI * Math.min(hop.t / hop.ms, 1)) * 0.5 : phase === 'map' && hat.held && !walking ? 0.7 : 0;
    const pulse = started ? 0 : 0.05 * Math.sin(clock * 3.6);
    D.drawHat(p, pos, hatSize(p) * (1 + 0.12 * up + pulse), 0.1, up);
    if (out) toe(p, out);
    words(p);
    if (phase === 'map') D.drawStride(p, { ...slip(), foot: strideX(), text: `一步 η＝${num(eta, eta < 0.1 ? 3 : 2)}`, lit: litPart() === 'eta' });
  }

  /** 圈圈外面寫著這個方向是上坡還是下坡。手機兩旁沒位置，固定寫在上面，手指也擋不到 */
  function toe(p: Paper, at: Pt): void {
    if (far(pos, at) < TINY) return;
    const v = slopeAlong(pos, aim);
    const flat = Math.abs(v) < 0.02;
    const text = flat ? '平的' : v > 0 ? `上坡 ${num(v)}` : `下坡 ${num(-v)}`;
    const size = small() ? 23 : 28;
    const [x, y] = p.px(pos);
    const [c, s] = small() ? [0, 1] : [Math.cos(aim), Math.sin(aim)];
    const r = (D.RING + (small() ? 0.38 : v > 0 ? D.tick(v) : 0)) * p.ux + size * 0.8;
    p.text(text, p.inv([x + c * r, y - s * r]), { pen: flat ? 'pencil' : v > 0 ? 'red' : 'ink', size, align: Math.abs(c) < 0.35 ? 'center' : c > 0 ? 'left' : 'right' });
  }

  /**
   * 公式亮著的那一項，圖上是哪裡：往右、往上就伸那隻腳去量，梯度就是那枝箭頭。
   * 腳伸多長、箭頭最短多長都和坡度無關，再平緩的地方點了也看得到，方向也不會錯。
   * 走到平的地方梯度是 0，沒有箭頭可以看，就畫在這趟出發的地方。
   */
  interface Term {
    part: string;
    at: Pt;
    /** 腳尖或箭頭尖。平的地方畫不出箭頭，就是 null */
    to: Pt | null;
    /** 畫在出發的地方，不是現在站的地方 */
    away: boolean;
    text: string;
  }
  const DIRS: Record<string, [t: number, name: string]> = { fx: [0, '往右走'], fy: [Math.PI / 2, '往上走'] };
  function term(p: Paper): Term | null {
    const part = litPart();
    if (!part || phase === 'lift' || sliding || (hop && !walking)) return null;
    const left = walking || (phase === 'map' && steep(pos) <= REST && steep(from) > REST);
    if (part === 'grad') {
      const at = left ? from : pos;
      const [fx, fy] = grad(at);
      const to = steep(at) <= REST ? null : tip(p, at);
      return { part, at, to, away: left, text: to && !(foot && started) ? `${left ? '起點的' : ''}梯度 (${num(fx)}, ${num(fy)})` : '' };
    }
    if (foot && started) return null;
    const reach = (at: Pt, t: number): Pt => {
      const [x, y] = p.px(at);
      const [c, s] = [Math.cos(t), Math.sin(t)];
      // 站在紙邊就伸短一點，整隻鞋子都要在紙上
      const edge = Math.min(c > 0.01 ? (p.w - margin - x) / c : Infinity, s > 0.01 ? y / s : Infinity) - shoe(p) * 0.7;
      const long = Math.min(Math.max(REACH * p.ux, hatSize(p) + 3 * shoe(p)), Math.max(edge, hatSize(p) + shoe(p)));
      return p.inv([x + long * c, y - long * s]);
    };
    if (part in DIRS) {
      const [t, name] = DIRS[part];
      // 起點伸出去的腳會被斗笠蓋住（才走一兩步，或剛好往那邊走），就在他站的地方量
      const away = left && (walking || [0, 0.25, 0.5, 0.75, 1].every((k) => far(mix(from, reach(from, t), k), pos) * p.ux > 1.5 * hatSize(p)));
      const at = away ? from : pos;
      const v = slopeAlong(at, t);
      return { part, at, to: reach(at, t), away, text: `${away ? '起點' : ''}${name}${Math.abs(v) < 0.02 ? '是平的' : ` 1，${v > 0 ? '高' : '低'} ${num(Math.abs(v))}`}` };
    }
    // 霧裡還沒有步子的紙條，一步多大就是腳伸多遠
    if (part === 'eta' && phase === 'fog') return { part, at: pos, to: reach(pos, Math.atan2(grad(pos)[1], grad(pos)[0]) + Math.PI), away: false, text: '一步多大，霧裡用腳決定' };
    return null;
  }

  /** 梯度的箭頭畫到哪：從斗笠邊緣算起，越陡越長 */
  function tip(p: Paper, at: Pt): Pt {
    const [fx, fy] = grad(at);
    const l = Math.hypot(fx, fy);
    const long = (hatSize(p) + 22) / p.ux + (phase === 'fog' ? 0.62 : 1.5) * Math.tanh(l * 0.9);
    return [at[0] + (fx / l) * long, at[1] + (fy / l) * long];
  }

  function arrows(p: Paper, t: Term | null): void {
    const width = small() ? 4 : 5;
    if (t?.away) D.drawStart(p, t.at, hatSize(p) * 0.8);
    // 霧裡量完一圈、地圖上拿著斗笠的時候，本來就有箭頭；公式在講別的項就讓它淡一點
    const own = !hop && !walking && steep(pos) > (phase === 'fog' ? 0.02 : REST) && ((phase === 'fog' && filled) || (phase === 'map' && (hat.held || !!line)));
    if (own && t?.part !== 'grad') p.arrow(pos, tip(p, pos), { pen: 'red', part: 'grad', width, alpha: t ? 0.3 : 1 });
    if (!t?.to) return;
    if (t.part === 'grad') p.arrow(t.at, t.to, { pen: 'red', part: 'grad', width });
    else D.drawLeg(p, t.at, t.to, shoe(p), { fill: YELLOW, part: t.part });
  }

  /** 風聲從嘴巴那邊吹過來 */
  function blow(p: Paper): void {
    const k = ((clock - 1.2) % 4.4) / 2.6;
    if (clock < 1.2 || k > 1) return;
    const d = far(pos, MOUTH) || 1;
    const [ux, uy] = [(MOUTH[0] - pos[0]) / d, -(MOUTH[1] - pos[1]) / d];
    const [cx, cy] = p.px(cam.x === undefined ? pos : [cam.x, cam.y]);
    const { w, h } = room();
    const side = noiseSide * 0.32;
    const [vx, vy] = [ux * Math.cos(side) - uy * Math.sin(side), ux * Math.sin(side) + uy * Math.cos(side)];
    const edge = Math.min((w * 0.46) / Math.max(Math.abs(vx), 0.01), (h * 0.46) / Math.max(Math.abs(vy), 0.01));
    D.drawBreath(p, [cx + vx * edge, cy + vy * edge], [-ux, -uy], k, small() ? 24 : 34);
  }
  let noiseSide = 1;

  const wordSize = () => (small() ? 19 : 24);
  /** 不能被字壓到的：斗笠、角落的鈕和紙條、靜音鈕、蓋上去的章 */
  function solid(p: Paper): D.Rect[] {
    const all = [D.square(...p.px(walking ? from : pos), hatSize(p)), tools, { x: 8, y: 8, w: 52, h: 52 }];
    if (phase === 'map') all.push(slip());
    const stamp = stage.querySelector<HTMLElement>('.stage-stamp:not(.away)');
    if (stamp) all.push({ x: stamp.offsetLeft, y: stamp.offsetTop, w: stamp.offsetWidth, h: stamp.offsetHeight });
    return all;
  }

  /** 圖上每一句話寫在哪：後寫的閃開先寫的 */
  function labels(p: Paper): { text: string; box: D.Rect }[] {
    const out: { text: string; box: D.Rect }[] = [];
    const taken = solid(p);
    const t = term(p);
    if (t?.to) for (const k of [0, 0.25, 0.5, 0.75, 1]) taken.push(D.square(...p.px(mix(t.at, t.to, k)), k ? 11 : hatSize(p) * 0.8));
    const page = { x: 6, y: 6, w: p.w - margin - 12, h: p.h - 12 };
    const soft = phase === 'map' ? D.features(p) : [];
    const say = (text: string, at: Pt, gap: number) => {
      const box = D.findRoom(D.tagSize(p.g, text, wordSize()), p.px(at), gap, page, taken, soft);
      taken.push(box);
      out.push({ text, box });
    };
    const rim = hatSize(p) + 5;
    // 站在平的地方點公式：斗笠旁邊那句先換成這一項是多少
    const left = num(steep(pos));
    const zero = !t || hop || steep(pos) > REST ? '' : t.part === 'grad' ? (left === '0' ? '平的，梯度是 0' : `梯度只剩 ${left}`) : t.away ? `這裡${DIRS[t.part][1]}是平的` : '';
    if (t?.text) say(t.text, t.to ?? t.at, !t.to ? rim : t.part === 'grad' ? 12 : shoe(p) * 0.6 + 8);
    if (zero) say(zero, pos, rim);
    else if (tag && !hop) say(tag.text, tag.at, rim);
    if (showMouth && phase === 'map') say('最低的在這裡', MOUTH, 0.74 * p.uy);
    for (const c of count) say(c.text, c.at, c.gap + 5);
    return out;
  }
  function words(p: Paper): void {
    for (const { text, box } of labels(p)) D.drawTag(p, text, box, wordSize());
  }

  /* ---------------------------------------------- 紙 */

  measure();
  Object.assign(cam, aimCam());
  paper = createPaper(stage, {
    view,
    pad: pad(),
    label: '濃霧裡的一塊山坡，中間一個戴斗笠的人，只看得到腳邊一圈',
    draw,
  });
  const sheet = paper;
  addEventListener('resize', measure);

  const box = () => {
    const { x, y } = sheet.box;
    const side = margin / sheet.ux;
    return { x: [x[0] + 0.2, x[1] - side - 0.2], y: [y[0] + 0.2, y[1] - 0.2] };
  };
  const inside = (at: Pt): Pt => {
    const b = box();
    const [x, y] = onBed(at);
    return [clamp(x, b.x[0], b.x[1]), clamp(y, b.y[0], b.y[1])];
  };
  /** 平的地方有一點黏，才放得準。坑會自己滑進去，不用黏 */
  const sticky = (at: Pt): Pt => {
    const flat = flatNear(at, Math.min(10 / sheet.ux, 0.25));
    return flat && flat.kind !== 'pit' ? flat.at : at;
  };
  /** 伸腳：離平走的方向不到幾度，就剛好擺在平的方向上 */
  function reachOut(at: Pt): Pt {
    let d = Math.min(far(pos, at), REACH);
    if (d < 1e-6) return pos;
    let t = Math.atan2(at[1] - pos[1], at[0] - pos[0]);
    if (d > TINY && steep(pos) > 0.1) {
      const [fx, fy] = grad(pos);
      const level = Math.atan2(fx, -fy);
      const off = Math.atan2(Math.sin(t - level), Math.cos(t - level));
      const side = Math.abs(off) < 0.1 ? 0 : Math.abs(off) > Math.PI - 0.1 ? Math.PI : NaN;
      if (!Number.isNaN(side)) d = levelReach(pos, (t = level + side), d);
    }
    return [pos[0] + d * Math.cos(t), pos[1] + d * Math.sin(t)];
  }

  let started = false;
  /** 跨到一半被抓住，人先踩到定位，比手多走了這一段 */
  let ahead: Pt = [0, 0];
  const hat = sheet.grip({
    at: START,
    label: '戴斗笠的人',
    step: 0.4,
    lock: (at) => (phase === 'map' ? sticky(inside(at)) : phase === 'fog' && !sliding && !bottom ? reachOut([at[0] + ahead[0], at[1] + ahead[1]]) : pos),
    say: () => (phase === 'fog' ? `往右${word(slopeAlong(pos, 0))}，往上${word(slopeAlong(pos, Math.PI / 2))}` : `高度 ${num(height(pos))}，坡度 ${num(steep(pos))}`),
    start: () => {
      walking = false;
      if (hop) {
        // 跨到一半就來抓：這一步先踩完
        const { to, done } = hop;
        ahead = [to[0] - pos[0], to[1] - pos[1]];
        [pos, hop] = [to, null];
        done();
      }
      clearTimeout(later);
    },
    move: (at) => {
      if (phase === 'fog') feel(at);
      else if (phase === 'map') {
        wipe();
        pos = at;
        line = { h: height(at), k: 1, hold: Infinity };
        const note = Math.round(height(at) * 5);
        sound.pluck(262 * 2 ** (note / 12), { gain: 0.1, id: 'height', gap: 70 });
      }
    },
    end: () => {
      ahead = [0, 0];
      if (phase === 'fog') {
        const to = foot;
        foot = null;
        if (to && far(pos, to) >= TINY) return step(to);
        hat.put(pos);
        // 本來就要滑下去的，手碰一下又放開，照樣滑
        arrive();
      } else if (phase === 'map') {
        reveal('line');
        // 按方向鍵的時候 end 每一下都會來，等手停了再放人走
        later = window.setTimeout(release, hat.held ? 700 : 60);
      }
    },
  });
  // 斗笠和鞋子自己就是黃的
  const noBlob = (grip: { el: HTMLElement }) => ((grip.el.nextElementSibling as HTMLElement).style.visibility = 'hidden');
  noBlob(hat);
  const word = (v: number) => (Math.abs(v) < 0.02 ? '是平的' : v > 0 ? `上坡 ${num(v)}` : `下坡 ${num(-v)}`);

  /* ---------------------------------------------- 霧裡：伸腳 */

  const bin = (t: number) => ((Math.round((t / TAU) * D.BINS) % D.BINS) + D.BINS) % D.BINS;
  function feel(at: Pt): void {
    if (sliding || bottom) return;
    foot = at;
    tag = null;
    if (far(pos, at) < TINY) return;
    const t = Math.atan2(at[1] - pos[1], at[0] - pos[0]);
    // 從上一個方向掃到這個方向，中間的都算量過
    let turn = Number.isNaN(aim) ? 0 : ((t - aim + 3 * Math.PI) % TAU) - Math.PI;
    if (Math.abs(turn) > 2) turn = 0;
    const steps = Math.max(Math.ceil((Math.abs(turn) / TAU) * D.BINS), 1);
    let fresh = false;
    for (let i = 0; i <= steps; i++) {
      const b = bin(t - turn + (turn * i) / steps);
      if (!Number.isNaN(slopes[b])) continue;
      slopes[b] = slopeAlong(pos, (b / D.BINS) * TAU);
      fresh = true;
    }
    const before = Number.isNaN(aim) ? NaN : slopeAlong(pos, aim);
    aim = t;
    const v = slopeAlong(pos, t);
    if (Math.abs(v) < 0.02 && Math.abs(before) >= 0.02) sfx.snap();
    else if (before !== v) sound.tone({ freq: 294 * 2 ** (v * 0.8), type: 'triangle', attack: 0.01, release: 0.14, gain: 0.07, id: 'slope', gap: 60 });
    if (fresh) measured();
  }

  /** 第一次要繞一圈；知道規矩之後，量兩個方向就算得出整圈 */
  function measured(): void {
    if (filled) return;
    const known = slopes.flatMap((v, i) => (Number.isNaN(v) ? [] : [i]));
    // 兩個方向只要不在同一條線上就算得出來，不必剛好差 90 度
    const apart = (i: number, j: number) => Math.abs(i - j) % (D.BINS / 2);
    const enough = revealed('ring') ? known.some((i) => known.some((j) => apart(i, j) >= D.BINS / 6 && apart(i, j) <= D.BINS / 3)) : known.length > D.BINS * 0.8;
    if (!enough) return;
    filled = true;
    const first = !revealed('ring');
    let i = bin(aim);
    const mine = slopes;
    const fill = () => {
      if (mine !== slopes) return false;
      for (let k = 0; k < (still ? D.BINS : 3); k++) slopes[(i + k) % D.BINS] = slopeAlong(pos, (((i + k) % D.BINS) / D.BINS) * TAU);
      i += 3;
      return slopes.some(Number.isNaN);
    };
    sheet.play(() => fill());
    sfx.scratch(1);
    reveal(first ? 'ring' : 'two');
  }

  /** 繞過一圈、又直直踩了兩步的人：第二步站定，他自己往右、往上各量一下給你看 */
  let straight = 0;
  function measureTwo(): void {
    if (phase !== 'fog' || sliding || bottom || tag || !revealed('ring') || revealed('two') || ++straight < 2) return;
    let t = 0;
    let done = 0;
    sheet.play((dt) => {
      // 手來了就讓給他
      if ('held' in hat.el.dataset || hop || sliding || phase !== 'fog') return false;
      t += dt;
      foot = null;
      const turn = t < 0.8 ? 0 : t > 0.95 && t < 1.75 ? 1 : -1;
      if (t >= 1.75) return false;
      if (turn < 0) return;
      if (turn >= done) [aim, done] = [NaN, turn + 1];
      feel([pos[0] + 0.5 * (1 - turn), pos[1] + 0.5 * turn]);
    });
  }

  function clearRing(): void {
    slopes = new Array<number>(D.BINS).fill(NaN);
    filled = false;
    aim = NaN;
  }

  function step(aimed: Pt): void {
    const g = steep(pos);
    const v = slopeAlong(pos, Math.atan2(aimed[1] - pos[1], aimed[0] - pos[0]));
    const flat = Math.abs(v) < 0.12 * g;
    const stride: Pt = [aimed[0] - pos[0], aimed[1] - pos[1]];
    const back = !!last && last[0] * stride[0] + last[1] * stride[1] < -0.3 * Math.hypot(...last) * Math.hypot(...stride);
    over = v < 0 && back ? over + 1 : 0;
    last = stride;
    const to = flat && g > 0.1 ? levelStep(pos, aimed) : aimed;
    clearRing();
    seen.push(pos);
    if (seen.length > 7) seen.shift();
    path.push(...(path.length ? [] : [pos]));
    leap(to, 260, () => {
      path.push(to);
      level = flat && g > 0.1 ? level + 1 : 0;
      if (level >= 3) {
        line = { h: height(to), k: 1, hold: 3.5 };
        test.check(0);
      } else if (level) test.say(`平走 ${level} 步，再 ${3 - level} 步`);
      else test.say(round && g <= 0.1 ? '這裡到處都平，先去陡一點的地方' : '');
      // 三步走完先讓他看一眼那條線，再決定要不要滑下去
      if (level === 3 && !still) later = window.setTimeout(arrive, 1500);
      else arrive();
      if (over >= 2 && !sliding && !bottom) tag = { text: '一步太大，跨過頭了。腳伸短一點', at: to };
      measureTwo();
    });
  }

  function leap(to: Pt, ms: number, done: () => void): void {
    sfx.tap();
    if (still) {
      pos = to;
      hat.put(pos);
      return done();
    }
    hop = { from: pos, to, t: 0, ms, done };
  }

  /** 離谷底不遠，腳一滑就到底了 */
  function arrive(): void {
    if (phase !== 'fog' || sliding || bottom) return;
    // 很窄的溝，怎麼踩都會跨過頭；跨到第四次就讓他順著溝滑下去
    const down = slide(pos, over >= 4 ? 6 : undefined);
    if (!down) return;
    sliding = true;
    foot = null;
    sound.noise({ attack: 0.05, release: 0.4, gain: 0.12, filter: { type: 'bandpass', freq: 2400, to: 500, q: 1 } });
    sheet.tween(120 + down.length * 16, (k) => (pos = down[Math.round(k * (down.length - 1))]), { ease: ease.inQuad }).then(() => {
      sliding = false;
      path.push(...down.filter((_, i) => i % 4 === 0));
      settle();
    });
  }
  function settle(): void {
    path.push(pos);
    [bottom, calm] = [true, 0];
    // 滑到一半就按了吹散霧，字留給霧散之後寫
    if (phase !== 'fog') return;
    slopes = D.around(pos);
    tag = { text: placeOf(pos) === '枕頭' ? '兩邊都是上坡，像一條溝。到底了' : '四面都是上坡。到底了', at: pos };
    sound.thud({ freq: 90, gain: 0.35 });
    test.say('');
  }

  /* ---------------------------------------------- 散霧、起霧 */

  function lift(): void {
    if (phase !== 'fog') return;
    clearTimeout(later);
    // 手寫字體載好之後鈕會變寬，看整張臉之前再量一次
    measure();
    phase = 'lift';
    foot = null;
    tag = null;
    clearRing();
    sound.noise({ attack: 0.9, release: 1.6, gain: 0.12, filter: { type: 'bandpass', freq: 300, to: 2600, q: 0.6 } });
    ['C4', 'G4', 'D5', 'A5'].forEach((n, i) => sound.pluck(n, { gain: 0.14, delay: 0.5 + i * 0.32 }));
    const start = { ...cam, r: fog.r };
    sheet.tween(2800, (k) => {
      const to = aimCam();
      cam.s = start.s * (to.s / start.s) ** k;
      // 先往後退、再移到中間，人才不會跑出畫面
      const m = still ? 1 : (1 / cam.s - 1 / start.s) / (1 / to.s - 1 / start.s || 1);
      cam.x = start.x + (to.x - start.x) * m;
      cam.y = start.y + (to.y - start.y) * m;
      fog.r = start.r + 7 * k * k;
      fog.k = 1 - clamp((k - 0.12) / 0.88, 0, 1) ** 1.5;
    }, { ease: ease.inOutCubic }).then(() => {
      phase = 'map';
      fog.k = 0;
      Object.assign(cam, aimCam());
      const place = placeOf(pos);
      tag = bottom ? { text: `你在${inPlace(place)}`, at: pos } : null;
      showMouth = place !== '嘴巴';
      sheet.canvas.setAttribute('aria-label', '霧散了，是一張仰躺著打呼的臉，全部用沿著最陡方向的鉛筆短線畫成');
      if (bottom) {
        document.querySelector('[data-fell]')!.textContent = fell(place);
        reveal('fog');
      }
      // 霧裡才做得到的事，散了就不用再等他做
      if (revealed('ring')) reveal('two');
      sync();
    });
    sync();
  }

  function fogIn(): void {
    round++;
    wipe();
    phase = 'fog';
    pos = STARTS[round % STARTS.length];
    [seen, bottom, level, last, over, from] = [[], false, 0, null, 0, pos];
    clearRing();
    fog.r = 1.45;
    hat.put(pos);
    sheet.tween(1300, (k) => (fog.k = k));
    sound.noise({ attack: 0.5, release: 0.9, gain: 0.1, filter: { type: 'bandpass', freq: 1800, to: 300, q: 0.6 } });
    sheet.canvas.setAttribute('aria-label', '濃霧裡的一塊山坡，中間一個戴斗笠的人，只看得到腳邊一圈');
    sync();
  }

  function sync(): void {
    fogButton.textContent = phase === 'map' ? '再起霧' : '吹散霧';
    fogButton.disabled = phase === 'lift';
    crowdButton.hidden = phase !== 'map';
    stride.show(phase === 'map');
  }

  /* ---------------------------------------------- 地圖上：放手，照規則走 */

  function release(): void {
    if (phase !== 'map') return;
    wipe();
    from = pos;
    path = [pos];
    line = { h: height(pos), k: 1, hold: 0.9 };
    walking = true;
    if (steep(pos) <= REST) return stopped();
    advance();
  }
  function advance(): void {
    if (!walking) return;
    if (steep(pos) <= REST || path.length > MOST) return stopped();
    const to = inside(descend(pos, eta));
    const ms = Math.max(170 * 0.93 ** (path.length - 1), 7);
    const land = () => {
      path.push(to);
      advance();
    };
    if (still) {
      pos = to;
      path.push(to);
      // 不演，直接到終點
      while (steep(pos) > REST && path.length <= MOST) path.push((pos = inside(descend(pos, eta))));
      hat.put(pos);
      return stopped();
    }
    if (path.length % 3 === 1 || eta > 0.08) sound.pluck(262 * 2 ** (Math.round(height(to) * 5) / 12), { gain: 0.09, id: 'walk', gap: 55 });
    hop = { from: pos, to, t: 0, ms, done: land };
  }

  function stopped(): void {
    walking = false;
    hop = null;
    const rest = steep(pos) <= REST;
    const place: Place = rest ? placeOf(pos) : '';
    const flat = rest ? flatNear(pos, 0.25) : undefined;
    const text =
      place === '嘴巴' ? '嘴巴，全臉最低' : place === '枕頭' ? '滾到枕頭上了' : place ? `卡在${place}` : { flat: `${flat?.name ?? '這裡'}是平的，不走了`, bounce: '跳來跳去，停不下來', slow: `走了 ${MOST} 步還沒到` }[stuck(path)];
    tag = { text, at: pos };
    if (rest) sound.thud({ freq: place === '嘴巴' ? 70 : 120, gain: 0.3 });
    reveal('rule');
    judge(place, flat);
    hat.put(pos);
  }

  /** 第三題做到過了，之後從鼻頭放人只是在玩 */
  let crossed = false;
  function judge(place: Place, flat: Flat | undefined): void {
    if (flat && flat.kind !== 'pit') {
      test.check(1);
      reveal('flat');
    }
    if (far(from, NOSE) > 0.8 || from[1] > NOSE[1] + 0.3) return;
    if (place === '嘴巴') {
      crossed = true;
      test.check(2);
    } else if (!crossed) test.say(verdict(path, eta, inside));
  }

  /* ---------------------------------------------- 調步子 */

  function slip() {
    // 小手機：兩顆鈕旁邊剩多少就用多少
    const [w, h] = small() ? [Math.min(178, stage.clientWidth - tools.x - tools.w - 20), 56] : [214, 74];
    return { x: stage.clientWidth - margin - w - (small() ? 10 : 22), y: stage.clientHeight - h - (small() ? 5 : 20), w, h };
  }
  const track = () => {
    const { x, w } = slip();
    return [x + 52, x + w - 26] as const;
  };
  const strideX = () => {
    const [a, b] = track();
    return a + (Math.log(eta / ETA.min) / Math.log(ETA.max / ETA.min)) * (b - a);
  };
  const strideAt = (): Pt => {
    const { y, h } = slip();
    return sheet.inv([strideX(), y + h * D.STRIDE_AT]);
  };
  const stride = sheet.grip({
    at: [0, 0],
    label: '一步多大，η',
    part: 'eta',
    step: 0.12,
    say: () => `η 等於 ${num(eta, 3)}`,
    lock: (at) => {
      const [a, b] = track();
      const { y, h } = slip();
      return sheet.inv([clamp(sheet.px(at)[0], a, b), y + h * D.STRIDE_AT]);
    },
    move: (at) => {
      const [a, b] = track();
      eta = ETA.min * (ETA.max / ETA.min) ** ((sheet.px(at)[0] - a) / (b - a));
      eta = Number(eta.toPrecision(2));
    },
    end: () => {
      // 換了步子，從剛剛出發的地方再走一次，差別才看得出來
      if (path.length < 2 || steep(from) <= REST) return;
      clearTimeout(later);
      later = window.setTimeout(() => {
        reveal('stride');
        pos = from;
        release();
      }, stride.held ? 700 : 60);
    },
  });

  noBlob(stride);

  /* ---------------------------------------------- 撒一把人 */

  let handful = 0;
  /** 每個坑裡已經有幾個人 */
  const seats = new Map<string, number>();
  const pitOf = (at: Pt) => {
    const place = placeOf(at);
    return place && place !== '枕頭' ? `${place}${Math.abs(at[0]) < 0.05 ? 0 : Math.sign(at[0])}` : '';
  };
  function scatter(): void {
    sheet.touch();
    wipe();
    const rng = createRng(7 + handful++);
    // 撒在五官附近，太外面的只會滾到枕頭上
    crowd = Array.from({ length: small() ? 130 : 200 }, () => {
      const [t, r] = [rng.range(0, TAU), Math.sqrt(rng.next())];
      return { path: [[2.7 * r * Math.cos(t), 3.4 * r * Math.sin(t) - 0.5] as Pt], done: false, seat: 0 };
    });
    seats.clear();
    crowdClock = 0;
    sound.noise({ release: 0.5, gain: 0.12, filter: { type: 'highpass', freq: 2500 } });
    if (still) while (crowd.some((c) => !c.done)) flow();
  }
  /** 大家一起走一步。走滿就停 */
  function flow(): void {
    let left = 0;
    for (const c of crowd) {
      if (c.done) continue;
      const at = c.path[c.path.length - 1];
      if (steep(at) <= REST || c.path.length > MOST) c.done = true;
      else {
        c.path.push(inside(descend(at, eta)));
        left++;
      }
      if (!c.done) continue;
      const pit = pitOf(at);
      if (pit) {
        c.seat = seats.get(pit) ?? 0;
        seats.set(pit, c.seat + 1);
      }
      sound.pluck(262 * 2 ** (Math.round(height(at) * 5) / 12), { gain: 0.07, id: 'land', gap: 45 });
    }
    if (!left) tally();
  }
  function tally(): void {
    const at = new Map(crowd.map((c) => [pitOf(c.path[c.path.length - 1]), c.path[c.path.length - 1]]));
    const nose = (seats.get('鼻孔1') ?? 0) + (seats.get('鼻孔-1') ?? 0);
    count = [...seats]
      .filter(([pit]) => !pit.startsWith('鼻孔'))
      .map(([pit, n]) => ({ text: `${n} 人`, at: at.get(pit)!, gap: D.heap(n, dot()) }));
    // 兩個鼻孔靠太近，合成一個寫在旁邊
    if (nose) count.push({ text: `鼻孔 ${nose} 人`, at: [1.75, -1.35], gap: 0 });
    const ends = crowd.map((c) => placeOf(c.path[c.path.length - 1]) || stuck(c.path));
    const n = (what: string) => ends.filter((e) => e === what).length;
    const pillow = n('枕頭');
    const b = box();
    if (pillow) count.push({ text: `枕頭 ${pillow} 人`, at: [b.x[0] + 1.1, sheet.inv([0, sheet.h - (small() ? 104 : 126)])[1]], gap: 0 });
    for (const [what, text] of [['flat', '停在平的地方'], ['bounce', '停不下來'], ['slow', '還沒走到']]) if (n(what)) count.push({ text: `${n(what)} 人${text}`, at: [b.x[1], b.y[1]], gap: 0 });
    reveal('crowd');
  }

  fogButton.addEventListener('click', () => {
    sheet.touch();
    if (phase === 'map') fogIn();
    else lift();
  });
  crowdButton.addEventListener('click', scatter);

  /* ---------------------------------------------- 每一幀 */

  function tick(dt: number): void {
    clock += dt;
    fog.drift = clock * 9;
    if (Math.floor((clock - 1.2) / 4.4) !== Math.floor((clock - dt - 1.2) / 4.4)) {
      noiseSide = -noiseSide;
      snore();
    }
    // 後面的步子比一幀還短，一次走好幾步
    for (let left = dt * 1000; hop && left > 0; ) {
      hop.t += left;
      left = hop.t - hop.ms;
      if (left < 0) pos = mix(hop.from, hop.to, ease.inOutQuad(hop.t / hop.ms));
      else {
        const { done, to } = hop;
        pos = to;
        hop = null;
        done();
      }
    }
    if (!foot && !(hat.held && !walking && !hop)) hat.put(pos);
    if (crowd.length && crowd.some((c) => !c.done)) {
      crowdClock += dt;
      // 先慢慢走讓人看清楚，後面越來越快
      for (let guard = 0; crowdClock > 0 && guard < 8; guard++) {
        crowdClock -= Math.max(0.09 * 0.95 ** crowd.reduce((n, c) => Math.max(n, c.path.length), 0), 0.012);
        flow();
      }
    }
    if (line && line.hold < Infinity) {
      line.hold -= dt;
      if (line.hold < 0 && (line.k -= dt * 1.6) <= 0) line = null;
    }
    if (phase === 'fog' && bottom && (calm += dt) > CALM) lift();
    if (phase === 'fog') {
      const to = aimCam();
      const go = (a: number, b: number, rate: number) => (still ? b : damp(a, b, rate, dt));
      [cam.x, cam.y, cam.s] = [go(cam.x, to.x, 3.2), go(cam.y, to.y, 3.2), go(cam.s, to.s, 3.2)];
      fog.at = pos;
      fog.seen = seen;
    } else if (phase === 'map') Object.assign(cam, aimCam());
    sheet.look(view);
    if (phase === 'map' && !stride.held) stride.put(strideAt());
  }

  /** 打呼，越靠近嘴巴越大聲 */
  function snore(): void {
    if (!started) return;
    const gain = clamp(0.2 - far(pos, MOUTH) * 0.022, 0.05, 0.2);
    sound.noise({ attack: 1.1, release: 1.3, gain, filter: { type: 'lowpass', freq: 190, to: 620, q: 1.5 }, id: 'snore' });
  }

  sheet.onTouch(() => {
    started = true;
    foot = null;
    clearRing();
  });
  sync();
  sheet.play(tick);

  // 示範：伸腳繞一圈，往最低的方向踩一步，再一次
  let lap = -1;
  /** 演到第幾秒、上一次叫到這裡是第幾秒。有人在看公式的時候先停著 */
  let [t, was] = [0, 0];
  sheet.attract((all) => {
    if (!litPart()) t += all - was;
    was = all;
    if (litPart() && !still) return;
    const T = 10.4;
    const now = Math.floor(t / T);
    if (now !== lap) {
      lap = now;
      [pos, seen, path] = [START, [], []];
      clearRing();
    }
    const at = t % T;
    const half = at < 5 ? at : at - 5;
    if (at > 9.6 || hop) return;
    const down = Math.atan2(grad(pos)[1], grad(pos)[0]) + Math.PI;
    if (half < 3) {
      // 減少動態效果時只會叫一次，前面的方向也要補上
      for (let q = still ? 0 : half; q <= half; q += 0.05) {
        const a = down + 0.5 + (q / 3) * (TAU - 0.5);
        quietly(() => feel(reachOut([pos[0] + 0.5 * Math.cos(a), pos[1] + 0.5 * Math.sin(a)])));
      }
    } else if (half < 3.7) foot = [pos[0] + 0.58 * Math.cos(down), pos[1] + 0.58 * Math.sin(down)];
    else if (foot) {
      const to = foot;
      foot = null;
      seen.push(pos);
      path.push(...(path.length ? [] : [pos]));
      clearRing();
      hop = { from: pos, to, t: 0, ms: 260, done: () => path.push(to) };
    }
  }, 2.6);
  /** 示範的時候不寫筆記、不出聲 */
  function quietly(fn: () => void): void {
    const keep = filled;
    filled = true;
    fn();
    filled = keep;
  }

  debug({
    paper: sheet,
    lift: () => (sheet.touch(), lift()),
    fogIn,
    /** 霧裡換一個地方站 */
    stand: (x: number, y: number) => {
      sheet.touch();
      pos = from = [x, y];
      hat.put(pos);
      clearRing();
    },
    scatter,
    step: (x: number, y: number) => (sheet.touch(), step(reachOut([pos[0] + x, pos[1] + y]))),
    ring: () => (sheet.touch(), (filled = true), (slopes = Array.from({ length: D.BINS }, (_, i) => slopeAlong(pos, (i / D.BINS) * TAU)))),
    drop: (x: number, y: number, e = eta) => {
      sheet.touch();
      eta = e;
      pos = sticky([x, y]);
      release();
    },
    nose: NOSE,
    /** 步子要拉到這個 η，鞋子還要往右幾 px */
    strideTo: (e: number) => (Math.log(e / eta) / Math.log(ETA.max / ETA.min)) * (track()[1] - track()[0]),
    /** 停在霧散到一半的樣子，拍封面用 */
    half: (o: { pos: Pt; cam: { x: number; y: number; s: number }; k: number; r: number }) => {
      phase = 'lift';
      [pos, path, seen] = [o.pos, [], []];
      clearRing();
      Object.assign(cam, o.cam);
      Object.assign(fog, { at: o.pos, k: o.k, r: o.r, seen: [] });
    },
    get state() {
      const [fx, fy] = grad(pos);
      return { down: Math.atan2(-fy, -fx), labels: labels(sheet), hat: D.square(...sheet.px(pos), hatSize(sheet)), panels: [tools, slip()], phase, pos, eta, steps: path.length, tag: tag?.text ?? '', count: count.map((c) => c.text), level, filled, fog: fog.k, scale: cam.s };
    },
  });
}
