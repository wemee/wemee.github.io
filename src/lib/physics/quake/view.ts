/** 半夜的一條街，和它底下。地板跟著手（或牛），樓頂跟著物理；窗戶亮幾扇就是醒了幾戶。 */
import type { FittedCanvas } from '@/lib/kit/canvas';
import { SNORE, type Level } from './core';
import { drawCar, drawCat, drawCow, type Cow, type Nap } from './critters';
import { layout, type Act, type Lot, type Place } from './layout';
import { survive } from './waves';

/** 某一刻的樣子：地板和樓頂的位移（mm），現場和重播共用 */
export interface Pose { x: number; u: number[]; swing: number[]; levels: Level[] }

export interface Look {
  act: Act;
  pose: Pose;
  /** 鏡頭跟著地板走掉的部分（mm）；地板 1 mm 畫成幾 px */
  cam: number; px: number;
  tags: (string | null)[];
  cow: Cow; mom: Cow;
  /** 鏡頭往海上看：0 在巷口、1 在媽媽那裡 */
  pan: number;
  /** 地震波正在路上：0 剛出發、1 到巷口；小牛的走 rings */
  ride: number | null; rings: number | null;
  cat: { on: number; held: { x: number; y: number } | null; nap: Nap; hop: number };
  car: { away: number; beep: boolean };
  /** 樓頂的球：繩長在畫面上佔幾成、相對樓頂的位移 mm、還在半空中多少 */
  ball: { rope: number; z: number; high: number } | null;
  home: { floors: number; floor: number } | null;
  paper: { near: number[]; far: number[]; now: 'near' | 'far' | null } | null;
  /** 過海的時候，天上那個大數字：還有幾公里 */
  km: number | null;
  /** 猜完才露面的那隻，0～1 */
  reveal: { which: 'near' | 'far'; go: number } | null;
  /** 媽媽在打呼：地底一直有慢慢的浪過來 */
  snoring: boolean;
  /** 天快亮了 */
  dawn: number;
}

const INK = '#0b2629', LIT = '#ffe08a', BONE = '#f4ead2', SOIL = '#f0982b';
const PX = 40;
const noise = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5; return s - Math.floor(s); };
/** 高的地方晃得多 */
const curve = (z: number) => z ** 1.25;

export function createView(view: FittedCanvas, calm: boolean) {
  const { ctx } = view;
  const awake = [0, 0, 0, 0];
  let place: Place | null = null, t = 0, dt = 0;
  /** 上一次畫完，能抓的東西在哪 */
  const spots = { cat: { x: 0, y: 0 }, cow: { x: 0, y: 0, r: 50 }, ball: { x: 0, y: 0, top: 0, span: 1 }, lots: [] as (Lot & { top: number; x: number })[], base: 0, tall: 0 };

  /** 換幕時樓和地面用滑的過去 */
  function settle(want: Place, frame: number) {
    if (!place || calm || place.wide !== want.wide) return (place = want);
    const k = 1 - Math.exp(-frame * 7), to = (a: number, b: number) => (Math.abs(b - a) < 0.3 ? b : a + (b - a) * k);
    const old = place;
    return (place = { ...want, base: to(old.base, want.base), lots: want.lots.map((l, i) => { const o = old.lots[i]; return o ? { ...l, cx: to(o.cx, l.cx), w: to(o.w, l.w), h: to(o.h, l.h) } : { ...l, h: 0 }; }) });
  }

  function draw(look: Look, frame: number) {
    t += dt = frame;
    const { width: W, height: H } = view, { pose: p, act } = look;
    const { base, lots, limit, wide } = settle(layout(W, H, act, look.home?.floors), frame);
    view.clear();
    const ground = limit * Math.tanh(((p.x - look.cam) * look.px) / limit);
    const sea = W + (wide ? 2600 : 1900), pan = look.pan * sea;

    sky(W, base, wide, pan, look.dawn);
    ctx.save(); ctx.translate(-pan, 0);
    soil(W, H, base, ground, pan);
    if (pan > 0) ocean(W, base, sea, pan, look);
    const lean = lots.map((lot, k) => bend(look, lot, k));
    if (pan < W + 60) street(W, look, base, lots, lean, ground);
    ctx.restore();

    const deep = base + (H - base) * 0.53;
    if (act === 'hand' && look.cow.eye > 0) drawCow(ctx, W / 2 + 73, base + (H < 700 ? 50 : 62), 1.4, { ...look.cow, eye: look.cow.eye * (t % 3.4 > 3.25 ? 0.1 : 1) });
    if (act === 'cow') {
      const s = H < 480 ? 0.66 : H < 700 && !wide ? 0.78 : 0.95, cx = wide ? W / 2 : W * 0.36;
      spots.cow = { x: cx - pan, y: deep, r: 58 * s };
      if (pan < W) drawCow(ctx, cx - pan, deep, s, look.cow);
      if (look.rings !== null) rings(cx - pan, deep, base, look.rings);
      if (pan > 0) { drawCow(ctx, W / 2 + sea - pan, base + 60 + (H - base - 60) * 0.52, wide ? 1.7 : H < 700 ? 1.25 : 1.6, look.mom, true); if (look.ride !== null) riding(W, base + 60 + (H - base - 60) * 0.6, sea, pan, look.ride); }
      if (look.paper && pan === 0 && (look.paper.near.length || look.paper.far.length)) paper(W, H, look.paper, wide);
    }
    if (look.reveal) { const { which, go } = look.reveal, mother = which === 'far'; drawCow(ctx, W / 2, H - (H - base) * 0.33 + (1 - go) * 40, (mother ? 1.45 : 0.8) * (H < 700 ? 0.8 : 1), { eye: mother ? 0 : 1, body: go, roll: 0, breath: Math.sin(t * 1.8) }, mother); }
    if (look.km !== null) far(W, base, look.km);
    if (look.snoring) snore(W, base + (H - base) * 0.53);
    spots.lots = lots.map((l, k) => ({ ...l, top: base - l.h, x: l.cx + ground + lean[k] })); spots.base = base; spots.tall = layout(W, H, act, 40).lots[3]?.h ?? 0;
  }

  /** 樓頂歪多少 px。小的時候照實畫，大的時候壓扁，不然會甩出畫面；波形不變 */
  function bend(look: Look, lot: Lot, k: number) {
    const { pose: p } = look, soft = calm ? 0.5 : 1;
    // 調球那一幕要看得出差幾倍，照比例畫
    if (look.act === 'ball') return p.u[k] * (lot.max / 15) * soft;
    const e = Math.max((p.swing[k] ?? 0) * PX, 0.01);
    return ((p.u[k] ?? 0) * PX * lot.max * Math.tanh((lot.soft * Math.tanh(e / lot.soft) + lot.more * e) / lot.max) * soft) / e;
  }

  function sky(W: number, base: number, wide: boolean, pan: number, dawn: number) {
    if (dawn > 0) { ctx.globalAlpha = Math.min(1, dawn / 0.75); for (const [h, c] of [[250, '#1c5557'], [186, '#6d6a50'], [130, '#d8873f']] as const) { ctx.fillStyle = c; ctx.fillRect(0, base - h * dawn, W, h * dawn); } ctx.globalAlpha = 1; }
    if (pan > 0) { ctx.fillStyle = '#a9c4bd'; for (let i = 0; i < 40; i++) ctx.fillRect((((noise(i, 1) * 1.6 * W - pan * 0.12) % (W * 1.6)) + W * 1.6) % (W * 1.6), 70 + noise(i, 2) * (base - 160), 2, 2); }
    ctx.fillStyle = '#f2dfae';
    ctx.beginPath(); ctx.arc(W * (wide ? 0.6 : 0.62) - pan * 0.02, base * (wide ? 0.17 : 0.4) + dawn * 40, 15, 0, 7); ctx.fill();
    if (pan > W * 2) return;
    // 遠方的山不動，才看得出是誰在動
    ctx.fillStyle = dawn > 0.3 ? '#2b5553' : '#184c50';
    ctx.beginPath(); ctx.moveTo(-pan * 0.6, base);
    for (let i = 0; i <= 12; i++) ctx.lineTo((i / 12) * W - pan * 0.6, base - 46 - 34 * Math.sin(i * 1.25 + 0.6) - 20 * noise(i, 3));
    ctx.lineTo(W * 1.2 - pan * 0.6, base); ctx.fill();
  }

  function soil(W: number, H: number, base: number, x: number, pan: number) {
    box(SOIL, pan, base, W, H - base);
    if (pan < W) { box('#2c2a2e', -60, base, W + 80, 20); for (let i = -4; i < W / 46 + 4; i++) { const at = i * 46 + x; if (at < W + 4) box('#f7e8c4', at, base + 9, 24, 3); } }
    // 地下的石頭和水管，抓著拖的時候看得出整塊在走
    const rows = Math.ceil((H - base - 30) / 33);
    for (let i = Math.floor(pan / 34) - 4; i < (pan + W) / 34 + 4; i++) for (let j = 0; j < rows; j++) {
      const n = noise(i, j);
      ctx.fillStyle = n > 0.5 ? '#d97d17' : '#f8b455';
      ctx.beginPath(); ctx.ellipse(i * 34 + n * 26 + x, base + 40 + j * 33 + noise(j, i) * 14, 4 + n * 8, 3 + n * 4, n * 3, 0, 7); ctx.fill();
    }
  }

  function street(W: number, look: Look, base: number, lots: Lot[], lean: number[], ground: number) {
    const { pose: p, cat } = look, unit = W < 700 ? W / 390 : 1.3;
    p.levels.forEach((l, k) => {
      const want = [0.05, 0.2, 0.5, 1][l] * (1 - look.dawn * 0.3);
      awake[k] += (want - awake[k]) * Math.min(1, dt * (want > awake[k] ? 5 : 0.35));
    });
    if (look.car.away < 1) drawCar(ctx, (lots[0].cx + lots[1].cx) / 2 - 2 + ground - look.car.away * W * 0.8, base + 6, 0.95 * unit * (look.act === 'home' ? 0.8 : 1), look.car.beep && Math.sin(t * 14) > 0);
    const order = lots.length > 3 ? [3, 0, 1, 2] : [0, 1, 2];
    for (const k of order) house(k, lots[k], ground, base, lean[k], look);
    if (look.ball) ball(look, lots[2], lots[2].cx + ground + lean[2], base - lots[2].h);
    if (lots[3]) sign(lots[3], ground, base, lean[3], look);
    // 貓趴在屋頂上，跟著樓頂走
    const on = cat.on, dx = [-0.2, -0.05, 0][on] * lots[on].w;
    spots.cat = cat.held ?? { x: lots[on].cx + ground + lean[on] + dx, y: base - lots[on].h - (on === 0 ? 20 : on === 1 ? 4 : 16) - cat.hop };
    const size = (look.act === 'cow' ? 1.25 : 0.95) * Math.min(1.25, unit);
    if (!cat.held) drawCat(ctx, spots.cat.x, spots.cat.y, size, cat.nap, t); else drawCat(ctx, cat.held.x, cat.held.y, size * 1.15, 'held', t);
    lots.forEach((lot, k) => {
      const text = look.tags[k];
      if (!text || k > 2) return;
      const loft = [40, 22, 24][k] + (on === k && !cat.held ? (cat.nap === 'sleep' ? 16 : 40) * size - 6 : 0);
      tag(text, p.levels[k], lot.cx + ground + lean[k], base - lot.h - loft, W);
    });
  }

  function house(k: number, lot: Lot, ground: number, base: number, lean: number, look: Look) {
    const floors = [3, 10, 30, look.home?.floors ?? 1][k], { w, h } = lot, fh = h / floors;
    if (h < 2) return;
    for (let i = 0; i < floors; i++) {
      const a = lean * curve(i / floors), b = lean * curve((i + 1) / floors);
      ctx.save();
      ctx.translate(lot.cx + ground + a, base - i * fh);
      ctx.transform(1, 0, -(b - a) / fh, 1, 0, 0);
      const on = (n: number) => noise(i * 7 + n, k + 1) < awake[k];
      if (k === 3) yours(i, w, fh + 0.6, on, look.home?.floor === i + 1, floors); else [town, flat, tower][k](i, w, fh + 0.6, on);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(lot.cx + ground + lean, base - h);
    ctx.rotate(((lean * 1.25) / h) * 0.6);
    [townTop, flatTop, towerTop, yourTop][k](w, lean);
    ctx.restore();
  }
  /** 你住的那一樓往旁邊伸出一塊牌子 */
  function sign(lot: Lot, ground: number, base: number, lean: number, look: Look) {
    if (!look.home || lot.h < 20) return;
    const { floors } = look.home, { w, h } = lot;
    const z = (look.home.floor - 0.5) / floors, x = lot.cx + ground + lean * curve(z), y = base - z * h;
    ctx.font = '700 15px "Noto Sans TC","PingFang TC",sans-serif';
    const text = look.tags[3] ?? `${look.home.floor} 樓`, loud = look.pose.levels[3] === 3, tw = ctx.measureText(text).width + 16;
    ctx.fillStyle = loud ? '#ffd23e' : BONE;
    ctx.beginPath(); ctx.moveTo(x + w / 2 - 5, y); ctx.lineTo(x + w / 2 + 6, y - 8); ctx.lineTo(x + w / 2 + 6, y + 8); ctx.fill();
    ctx.fillRect(x + w / 2 + 5, y - 13, tw, 26);
    ctx.fillStyle = INK; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillText(text, x + w / 2 + 13, y + 1);
  }

  function ball(look: Look, lot: Lot, x: number, y: number) {
    const { rope, z, high } = look.ball!, r = Math.min(24, lot.w * 0.3), span = Math.min(lot.h * 0.6, 250);
    const top = y - 20 - high * 260, len = 52 + rope * span, bx = x + z * 1.7 * (calm ? 0.5 : 1), by = top + len;
    spots.ball = { x: bx, y: by, top, span };
    box('#8a6438', x - 22, y - 24, 44, 5); box('#8a6438', x - 20, y - 24, 4, 22); box('#8a6438', x + 16, y - 24, 4, 22);
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x - 4, top); ctx.lineTo(bx - 4, by - r * 0.8); ctx.moveTo(x + 4, top); ctx.lineTo(bx + 4, by - r * 0.8); ctx.stroke();
    ctx.fillStyle = '#e8a21c'; ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.clip();
    for (let i = -5; i <= 5; i++) box(i % 2 ? '#c98412' : '#f6c251', bx - r, by + (i * r) / 5 - 1, r * 2, i % 2 ? 2 : 1.4);
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.stroke();
  }

  /** 海：從巷口往外五百公里 */
  function ocean(W: number, base: number, sea: number, pan: number, look: Look) {
    const from = Math.max(W + 14, pan - 10), to = pan + W + 10, bob = (x: number) => (look.ride === null ? 0 : swell(x, front(W, sea, look.ride)) * 0.5);
    if (to < from) return;
    box('#17626a', from, base, to - from, 60); box('#0f4d55', from, base + 34, to - from, 26);
    if (pan < W * 1.4) { ctx.fillStyle = '#e9cf98'; ctx.beginPath(); ctx.moveTo(W - 6, base); ctx.lineTo(W + 16, base); ctx.lineTo(W + 74, base + 60); ctx.lineTo(W - 6, base + 60); ctx.fill(); }
    ctx.strokeStyle = '#5fa3a5'; ctx.lineWidth = 2; ctx.beginPath();
    for (let x = Math.floor(from / 26) * 26; x < to; x += 26) if (x > W + 20) { ctx.moveTo(x, base + 8 + bob(x)); ctx.quadraticCurveTo(x + 7, base + 3 + bob(x), x + 14, base + 8 + bob(x)); }
    ctx.stroke();
    const at = (f: number) => W / 2 + f * sea, seen = (x: number) => x > pan - 160 && x < pan + W + 160;
    // 小島、漁船、魚
    let x = at(0.34); if (seen(x)) { ctx.fillStyle = '#184c50'; ctx.beginPath(); ctx.moveTo(x - 90, base + 8); ctx.quadraticCurveTo(x - 40, base - 58, x - 4, base - 44); ctx.quadraticCurveTo(x + 40, base - 26, x + 70, base - 20); ctx.lineTo(x + 104, base + 8); ctx.fill(); }
    x = at(0.58); if (seen(x)) { const y = base + 6 + bob(x); ctx.fillStyle = BONE; ctx.beginPath(); ctx.moveTo(x - 34, y - 12); ctx.lineTo(x + 36, y - 15); ctx.lineTo(x + 24, y + 2); ctx.lineTo(x - 26, y + 2); ctx.fill(); box('#d9534a', x - 34, y - 13, 70, 3); box(BONE, x - 8, y - 28, 18, 14); box(LIT, x - 4, y - 25, 9, 6); for (let i = 0; i < 5; i++) { box('#ffd23e', x - 30 + i * 14, y - 35, 6, 6); } box('#a9c4bd', x - 30, y - 36, 62, 1.5); }
    for (const [f, y] of [[0.24, 26], [0.47, 40], [0.5, 24], [0.71, 34], [0.86, 22]]) { x = at(f); if (seen(x)) { ctx.fillStyle = '#5fa3a5'; ctx.beginPath(); ctx.ellipse(x, base + y, 10, 4.5, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.moveTo(x + 8, base + y); ctx.lineTo(x + 16, base + y - 5); ctx.lineTo(x + 16, base + y + 5); ctx.fill(); } }
    ctx.fillStyle = INK; ctx.font = '700 14px "Noto Sans TC","PingFang TC",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (const km of [100, 200, 300, 400]) { x = at(km / 500); if (seen(x)) { box(INK, x - 1, base + 60, 2, 10); ctx.fillText(`${km} 公里`, x, base + 88); } }
  }

  /** 波前在哪（世界座標）；波跟在後面 */
  const front = (W: number, sea: number, ride: number) => W / 2 + sea * (1 - ride) - 60;
  const tail = (d: number) => (d < 0 ? 0 : (1 - Math.exp(-d / 40)) * Math.exp(-((d / 330) ** 2)));
  const swell = (x: number, f: number) => tail(x - f) * 26 * Math.sin((x - f) * 0.036);

  /** 陪著地震跑回巷口：快的抖動照真的衰減一路變小 */
  function riding(W: number, y: number, sea: number, pan: number, ride: number) {
    const f = front(W, sea, ride), km = 500 * ride, jitter = survive(3, km) / survive(0.45, km);
    ctx.strokeStyle = BONE; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath();
    for (let sx = 0; sx <= W; sx += 2) { const x = sx + pan, d = x - f, yy = y + swell(x, f) + tail(d) * 30 * jitter * Math.sin(d * 0.52) ; if (sx === 0) ctx.moveTo(sx, yy); else ctx.lineTo(sx, yy); }
    ctx.stroke();
  }

  /** 過海的時候天上很空，就把距離寫大一點 */
  function far(W: number, base: number, km: number) {
    // 樓進畫面就讓開
    ctx.globalAlpha = Math.min(1, Math.max(0, (km - (W < 700 ? 40 : 100)) / 40)); ctx.fillStyle = BONE; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '900 84px "Noto Sans TC","PingFang TC",sans-serif'; ctx.fillText(String(km), W / 2, base * 0.68);
    ctx.font = '700 20px "Noto Sans TC","PingFang TC",sans-serif'; ctx.fillText('公里', W / 2, base * 0.68 + 32); ctx.globalAlpha = 1;
  }

  /** 打呼從右邊一波一波過來 */
  function snore(W: number, y: number) {
    ctx.strokeStyle = BONE; ctx.lineWidth = 4; ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath();
    for (let x = 0; x <= W; x += 4) { const yy = y + 8 * Math.sin((x / 150 + t / SNORE.period) * Math.PI * 2); if (x) ctx.lineTo(x, yy); else ctx.moveTo(x, yy); }
    ctx.stroke();
    ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const i of [0, 1, 2]) { const q = (t / SNORE.period + i / 3) % 1; ctx.globalAlpha = Math.sin(Math.PI * q); ctx.font = `900 ${14 + q * 12}px "Noto Sans TC",sans-serif`; ctx.fillText('Z', W - 24 - q * 62, y - 14 - q * 26); }
    ctx.globalAlpha = 1;
  }

  /** 小牛就在腳下：抖抖的圈圈往上衝 */
  function rings(x: number, y: number, base: number, go: number) {
    ctx.strokeStyle = BONE; ctx.lineWidth = 3;
    for (const lag of [0, 0.14, 0.28]) {
      const q = (go - lag) / 0.72; if (q <= 0 || q > 1) continue;
      const r = 40 + q * 190; ctx.globalAlpha = 1 - q; ctx.beginPath();
      for (let a = -Math.PI * 0.93; a <= -Math.PI * 0.07; a += 0.02) { const rr = r + Math.sin(a * 48) * 3.4, py = y + rr * Math.sin(a); if (py < base + 20) { ctx.moveTo(x + rr * Math.cos(a), base + 20); continue; } ctx.lineTo(x + rr * Math.cos(a), py); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /** 地震儀的紀錄紙：兩次用同一把尺畫，擺在一起 */
  function paper(W: number, H: number, { near, far, now }: NonNullable<Look['paper']>, wide: boolean) {
    const w = Math.min(W - 24, 620), x = (W - w) / 2, h = wide ? 58 : 50, y = H - h - 8, mid = y + h / 2 + 4, split = x + w * 0.3;
    box(BONE, x, y, w, h);
    for (let i = 1; i < 31; i++) box(i % 5 ? '#e6d5ac' : '#d3bd87', x + (w * i) / 31, y, 1, h);
    box(INK, split - 1, y, 2, h);
    ctx.font = '700 12px "Noto Sans TC","PingFang TC",sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = INK;
    for (const [list, name, from, room, live] of [[near, '12 公里', x, split - x, now === 'near'], [far, '500 公里', split, x + w - split, now === 'far']] as const) {
      const n = list.length; if (!n) continue;
      ctx.fillText(name, from + 6, y + 4);
      const each = Math.min((w / 31) / 60, (room - 4) / n), top = from === x ? 6.4 : 3.1;
      ctx.strokeStyle = '#c23a22'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.beginPath();
      for (let i = 0; i < n; i++) { const px = from + 3 + i * each, py = mid - (list[i] / top) * (h / 2 - 7); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      ctx.stroke();
      if (live) { ctx.fillStyle = '#c23a22'; ctx.beginPath(); ctx.arc(from + 3 + n * each, mid - (list[n - 1] / top) * (h / 2 - 7), 3.5, 0, 7); ctx.fill(); ctx.fillStyle = INK; }
    }
  }

  const box = (color: string, x: number, y: number, w: number, h: number) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };

  /** 三樓透天：紅磚色小口磚、鐵捲門、鐵窗 */
  function town(i: number, w: number, h: number, on: (n: number) => boolean) {
    box('#b04a35', -w / 2, -h, w, h); box('#8c3626', w / 2 - w * 0.13, -h, w * 0.13, h);
    if (i === 0) {
      box('#8d9ba0', -w * 0.42, -h * 0.8, w * 0.5, h * 0.8);
      for (let n = 1; n < 6; n++) box('#6f7d83', -w * 0.42, -h * 0.8 + n * h * 0.13, w * 0.5, 1);
      box(on(1) ? LIT : '#3d1a14', w * 0.14, -h * 0.74, w * 0.17, h * 0.74);
    } else {
      box('#e4d3b4', -w * 0.44, -h * 0.84, w * 0.77, h * 0.66);
      for (const n of [0, 1]) box(on(n) ? LIT : INK, -w * 0.4 + n * w * 0.35, -h * 0.77, w * 0.33, h * 0.52);
      for (let n = 0; n < 9; n++) box('#e4d3b4', -w * 0.4 + n * w * 0.084, -h * 0.77, 1.2, h * 0.52);
    }
    box('#6f2a1d', -w / 2, -2, w, 2);
  }
  function townTop(w: number, lean: number) {
    // 鐵皮加蓋、水塔、貓
    box('#2f8066', -w * 0.5, -5, w * 0.62, 5);
    box('#3f9b7d', -w * 0.44, -17, w * 0.5, 12);
    box('#1f5f4b', -w * 0.52, -20, w * 0.66, 4);
    ctx.save(); ctx.translate(w * 0.32, 0); ctx.rotate(lean * 0.006);
    box('#7a868b', -9, -6, 2, 6); box('#7a868b', 7, -6, 2, 6); box('#c9d3d4', -11, -27, 22, 21); box('#e9efee', -7, -27, 5, 21); box('#95a3a6', -11, -20, 22, 1.5); box('#95a3a6', -11, -13, 22, 1.5);
    ctx.restore();
  }

  /** 十樓公寓：綠瓷磚、陽台、冷氣 */
  function flat(i: number, w: number, h: number, on: (n: number) => boolean) {
    box('#86b39c', -w / 2, -h, w, h); box('#5f8d78', w / 2 - w * 0.12, -h, w * 0.12, h);
    if (i === 0) { box('#33564b', -w * 0.42, -h * 0.82, w * 0.32, h * 0.82); box(LIT, -w * 0.04, -h * 0.82, w * 0.34, h * 0.82); box('#c33b2a', -w * 0.06, -h, w * 0.38, h * 0.24); return; }
    for (const n of [0, 1, 2]) box(on(n) ? LIT : INK, -w * 0.43 + n * w * 0.275, -h * 0.82, w * 0.21, h * 0.56);
    box('#d9e5d8', -w * 0.46, -h * 0.34, w * 0.27, h * 0.26);
    if (noise(i, 9) > 0.45) box('#cfd8d4', w * 0.15, -h * 0.3, w * 0.13, h * 0.24);
    box('#5f8d78', -w / 2, -1.2, w, 1.2);
  }
  function flatTop(w: number, lean: number) {
    box('#5f8d78', -w / 2, -4, w, 4);
    ctx.strokeStyle = '#d9e5d8'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-w * 0.42, -4); ctx.lineTo(-w * 0.42, -20); ctx.lineTo(w * 0.2, -20); ctx.lineTo(w * 0.2, -4); ctx.stroke();
    ['#e8dcc0', '#d8573f', '#f0b13c'].forEach((c, n) => { ctx.save(); ctx.translate(-w * 0.32 + n * w * 0.17, -20); ctx.rotate(-lean * 0.022); box(c, 0, 0, w * 0.12, 12); ctx.restore(); });
    box('#5f8d78', w * 0.26, -17, w * 0.18, 17);
  }

  /** 三十樓大樓 */
  function tower(i: number, w: number, h: number, on: (n: number) => boolean) {
    box('#dcb27c', -w / 2, -h, w, h); box('#b0854f', w / 2 - w * 0.13, -h, w * 0.13, h);
    if (i < 2) { box(i ? '#8a6438' : LIT, -w * 0.38, -h, w * 0.66, h); return; }
    for (let n = 0; n < 4; n++) box(on(n) ? LIT : '#28464a', -w * 0.43 + n * w * 0.2, -h * 0.78, w * 0.155, h * 0.56);
  }
  function towerTop(w: number) {
    box('#b0854f', -w / 2, -4, w, 4); box('#dcb27c', -w * 0.28, -16, w * 0.5, 13); box('#b0854f', w * 0.12, -16, w * 0.1, 13);
    box('#8a6438', -1, -34, 2, 18);
    ctx.fillStyle = '#ff5a3c'; ctx.beginPath(); ctx.arc(0, -35, 3, 0, 7); ctx.fill();
  }

  /** 你家：藍色小磁磚，你住的那層永遠亮著 */
  function yours(i: number, w: number, h: number, on: (n: number) => boolean, me: boolean, floors: number) {
    box('#5f97b8', -w / 2, -h, w, h); box('#437795', w / 2 - w * 0.12, -h, w * 0.12, h);
    if (i === 0 && floors > 1) { box('#22465a', -w * 0.4, -h * 0.84, w * 0.3, h * 0.84); box(me ? LIT : '#22465a', -w * 0.02, -h * 0.8, w * 0.36, h * 0.6); return; }
    if (me) { box('#ffd23e', -w * 0.5, -h, w * 0.88, h); box(INK, -w * 0.08, -h * 0.62, w * 0.09, h * 0.62); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(-w * 0.035, -h * 0.66, Math.min(4, h * 0.22), 0, 7); ctx.fill(); return; }
    for (const n of [0, 1, 2]) box(on(n) ? LIT : '#22465a', -w * 0.43 + n * w * 0.275, -h * 0.8, w * 0.2, h * 0.56);
    if (h > 7) box('#437795', -w / 2, -1.2, w, 1.2);
  }
  function yourTop(w: number) {
    box('#437795', -w / 2, -4, w, 4); box('#c9d3d4', w * 0.1, -20, 18, 16); box('#e9efee', w * 0.1 + 3, -20, 4, 16);
  }

  /** 樓頂的牌子：這一棟現在怎麼說 */
  function tag(text: string, level: Level, x: number, y: number, W: number) {
    const loud = level === 3, size = loud ? 21 : 15;
    ctx.font = `${loud ? 900 : 700} ${size}px "Noto Sans TC","PingFang TC",sans-serif`;
    const w = ctx.measureText(text).width + 18, h = size + 14;
    const left = Math.min(Math.max(x - w / 2, 6), W - w - 6), top = Math.max(W < 700 ? 60 : 8, y - h);
    y = top + h; x = Math.min(Math.max(x, left + 9), left + w - 9);
    box(loud ? '#ffd23e' : BONE, left, top, w, h);
    ctx.beginPath(); ctx.moveTo(x - 6, y - 0.5); ctx.lineTo(x + 6, y - 0.5); ctx.lineTo(x, y + 8); ctx.fill();
    ctx.fillStyle = INK; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(text, left + w / 2, top + h / 2 + 1);
  }

  return { draw, spots, get place() { return place; } };
}
