/** 地面到整顆地球的畫面：從巷口的一個人，一路拉遠到地球切開。人不跟著縮到看不見，會變成站在地球上的巨人。 */
import type { FittedCanvas } from '@/lib/kit';
import { clamp, EARTH, exitKm, frame, type Spot, type Way } from './core';
import { FACE, GRASS, INK, isWide, label as write, mix, moonDisc, person, PINK, rad, rgb, skyTone, smooth, SOIL, stars, YELLOW, type Mouth } from './figure';
import { moonFrom, moonPhase, sunFrom } from './sky';
import { landAt } from './world';

export interface View {
  /** 0 巷口 → 1 整顆地球 */
  zoom: number;
  /** 0 看得到海陸 → 1 切開 */
  cut: number;
  /** 手臂往下幾度 */
  arm: number;
  /** 還在想，手晃來晃去 */
  lost: boolean;
  mine: number | null;
  /** 傳網址來的朋友指的 */
  friend: number | null;
  /** 兩條線各畫到哪，0～1 */
  mineLen: number;
  trueLen: number;
  pin: number;
  /** 看完答案之後拖著玩的那條線 */
  probe: number | null;
  time: number;
}
const TRUE = '#ffffff', SPACE = [23, 25, 58];
/** 巷口的夜色比墨線淺一點，人的輪廓才看得到 */
const NIGHT = [48, 53, 108];

export function createScene(view: FittedCanvas) {
  const ctx = view.ctx;
  const globe = document.createElement('canvas');
  const SIZE = 520;
  globe.width = globe.height = SIZE;
  let rim: boolean[] = [];
  let way: Way, goal = '', here: Spot;
  /** 家裡現在的天空：太陽、月亮多高，天多黑（0～1） */
  let sun = 40, moon = -1, phase = { lit: 1, growing: true }, dark = 0;
  /** 上面標題和下面說明各佔掉多少 */
  let top = 120, bottom = 180;
  const label = (text: string, x: number, y: number, o: Parameters<typeof write>[4] = {}) => write(ctx, text, x, y, { wide: view.width, ...o });

  function setGoal(from: Spot, w: Way, name: string) {
    way = w; goal = name; here = from;
    const f = frame(from, w.heading), g = globe.getContext('2d')!, img = g.createImageData(SIZE, SIZE), R = SIZE / 2;
    const spot = (x: number, y: number, z: number) => {
      const p = f.right.map((v, i) => v * x + f.up[i] * y + f.near[i] * z);
      return landAt((Math.asin(clamp(p[2], -1, 1)) * 180) / Math.PI, (Math.atan2(p[1], p[0]) * 180) / Math.PI);
    };
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const x = (i + 0.5) / R - 1, y = 1 - (j + 0.5) / R, d = x * x + y * y;
      if (d > 1) continue;
      const land = smooth(spot(x, y, Math.sqrt(1 - d)), 0.42, 0.58), k = (j * SIZE + i) * 4, dim = 1 - 0.3 * d * d;
      img.data[k] = mix(38, 116, land) * dim; img.data[k + 1] = mix(118, 188, land) * dim; img.data[k + 2] = mix(170, 92, land) * dim;
      img.data[k + 3] = 255 * clamp((1 - Math.sqrt(d)) * R, 0, 1);
    }
    g.putImageData(img, 0, 0);
    rim = Array.from({ length: 240 }, (_, i) => { const a = (i / 240) * 2 * Math.PI; return spot(Math.sin(a), Math.cos(a), 0) > 0.5; });
  }

  /** 照這個時間換家裡的天空 */
  function light(at: number) { sun = sunFrom(here, at).alt; moon = moonFrom(here, at).alt; phase = moonPhase(at); dark = smooth(sun, -1, -8); }
  /** 太陽或月亮掛在哪：高的時候都在同一個地方，快下山才往屋頂後面沉。ground 是地面，s 是縮放 */
  function hang(ground: number, high: number, s: number) {
    const x = view.width * (isWide() ? 0.8 : 0.84), r = 34 * s + 6, y = (alt: number) => mix(ground + r * 0.6, high, smooth(alt, -3, 13));
    if (sun > -3) disc(x, mix(-60, y(sun), s), r, '#ff7a4d');
    else if (moon > 0) moonDisc(ctx, { x, y: mix(-60, y(moon), s) }, r * 0.8, phase);
  }
  /** 第二幕的洞口也用同一片天。shift 是地面比站著的時候低多少 */
  function heaven(ground: number, shift: number) {
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, view.width, ground); ctx.clip();
    ctx.fillStyle = rgb(skyTone(sun, NIGHT), SPACE, 0); ctx.fillRect(0, 0, view.width, ground);
    if (dark > 0) stars(ctx, view.width, view.height, dark);
    hang(ground, top + (lens(0).y - top) * 0.42 + shift, 1); ctx.restore();
  }

  /** 拉到 zoom 這麼遠時，腳在哪、地球半徑幾 px */
  function lens(zoom: number) {
    const W = view.width, H = view.height, room = H - top - bottom, wide = isWide();
    const e = smooth(zoom, 0, 1) * 0.35 + zoom * 0.65;
    // 拉遠之後說明變長：手機留下面一塊，寬螢幕搬到右邊
    // 底下的字要 268；手機高的話往下讓一點，標題底下那排字才不會壓到人
    const head = H < 480 ? 64 : !wide ? clamp(H - 268 - W * 0.68, 138, 178) : 138, last = Math.min(W * (wide ? 0.24 : 0.34), (H - head - (wide ? 40 : 268)) / 2, 330);
    const tall = clamp(Math.min(room * 0.44, W * 0.5), 90, 270);
    const end = { x: W * (wide ? 0.33 : 0.42), y: head };
    const start = { x: W * (wide ? 0.42 : 0.33), y: top + room * 0.6 };
    return {
      W, H, e, wide, R: Math.exp(mix(Math.log(90000), Math.log(Math.max(last, 60)), e)), first: 90000,
      x: mix(start.x, end.x, e), y: mix(start.y, end.y, e), tall: mix(tall, 58, smooth(e, 0.15, 1)),
    };
  }
  /** 手臂和線從哪裡出發：近看是肩膀，拉遠之後是腳下 */
  function hinge(zoom: number) {
    const l = lens(zoom), lift = l.tall * 0.62;
    return { x: l.x, y: l.y - lift * (1 - smooth(l.e, 0.3, 0.95)) };
  }
  const shoulder = (zoom: number) => { const l = lens(zoom); return { x: l.x, y: l.y - l.tall * 0.62 }; };

  /** 手指在畫面上的位置 → 往下幾度。指到背後就當作指正上或正下 */
  function dipAt(p: { x: number; y: number }, zoom: number) {
    const o = zoom < 0.5 ? shoulder(zoom) : hinge(zoom);
    return clamp((Math.atan2(p.y - o.y, Math.max(p.x - o.x, 0)) * 180) / Math.PI, -90, 90);
  }

  function ray(o: { x: number; y: number }, dip: number, len: number, color: string, width: number, dash: number[] = []) {
    const a = rad(dip), x = o.x + Math.cos(a) * len, y = o.y + Math.sin(a) * len;
    ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(x, y);
    ctx.lineCap = 'round'; ctx.setLineDash([]); ctx.strokeStyle = INK; ctx.lineWidth = width + 4; ctx.stroke();
    ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); ctx.setLineDash([]);
    return { x, y };
  }
  function dot(x: number, y: number, r: number, color: string) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = INK; ctx.stroke();
  }

  /** 巷子的樓，地面在 (x, y)，s 是縮放 */
  function town(x: number, y: number, s: number) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    // 遠的一排樓，近的一排樓加頂樓水塔
    ctx.fillStyle = rgb([242, 179, 111], [58, 62, 120], dark);
    for (let i = -14; i < 30; i++) { const h = 70 + ((i * i * 37 + i * 91) % 90 + 90) % 90; ctx.fillRect(i * 62, -h, 58, h); }
    for (let i = -9; i < 18; i++) {
      if (i > -2 && i < 2) continue;
      const h = 90 + ((i * i * 53 + i * 17) % 80 + 80) % 80, X = i * 104;
      ctx.fillStyle = i % 2 ? rgb([217, 119, 77], [78, 66, 128], dark) : rgb([229, 141, 91], [88, 74, 138], dark); ctx.fillRect(X, -h, 92, h);
      ctx.fillStyle = rgb([139, 59, 52], [46, 38, 84], dark); ctx.fillRect(X - 3, -h, 98, 7);
      for (let r = 0; r < Math.floor((h - 34) / 30); r++) for (let c = 0; c < 3; c++) { ctx.fillStyle = rgb([255, 240, 207], (r * 5 + c * 3 + i * 7 + 90) % 5 < 2 ? [255, 210, 120] : [62, 52, 108], dark); ctx.fillRect(X + 11 + c * 26, -h + 20 + r * 30, 17, 15); }
      ctx.fillStyle = rgb([207, 214, 216], [128, 132, 172], dark); ctx.fillRect(X + 56, -h - 26, 22, 20); ctx.fillStyle = rgb([139, 59, 52], [46, 38, 84], dark); ctx.fillRect(X + 59, -h - 6, 3, 6); ctx.fillRect(X + 72, -h - 6, 3, 6);
    }
    ctx.restore();
  }

  const disc = (x: number, y: number, r: number, color: string) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = color; ctx.fill(); };
  /** 切開的地球。layers 是裡面分層畫得多明顯，0 就是一整顆同一個顏色 */
  function planet(cx: number, cy: number, R: number, layers = 1, plain = false) {
    ctx.globalAlpha = 0.3; disc(cx, cy, R + 9, '#7fd4ff'); ctx.globalAlpha = 1;
    disc(cx, cy, R, '#c93d22');
    if (layers > 0) { ctx.globalAlpha = layers; disc(cx, cy, (R * 3480) / EARTH, '#ff8a2b'); disc(cx, cy, (R * 1221.5) / EARTH, YELLOW); ctx.globalAlpha = 1; }
    ctx.lineCap = 'butt'; ctx.lineWidth = 6;
    for (let i = 0; i < 240; i++) { const a = ((i - 0.6) / 240) * 2 * Math.PI - Math.PI / 2; ctx.beginPath(); ctx.arc(cx, cy, R - 2, a, a + (1.3 / 240) * 2 * Math.PI); ctx.strokeStyle = plain ? '#5cb274' : rim[i] ? '#74bc5c' : '#3d94c4'; ctx.stroke(); }
  }

  function draw(v: View, mouth?: Mouth) {
    const l = lens(v.zoom), { W, H, R } = l, cx = l.x, cy = l.y + R, night = smooth(l.e, 0.35, 0.8);
    view.clear(rgb(skyTone(sun, NIGHT), SPACE, night));
    if (night > 0 || dark > 0) stars(ctx, W, H, Math.max(night, dark));
    if (night < 1 && l.R / l.first > 0.02) hang(l.y, top + (l.y - top) * 0.42, Math.pow(l.R / l.first, 0.5));
    // 大氣
    if (l.e > 0.3) { ctx.globalAlpha = smooth(l.e, 0.3, 0.7) * 0.3; disc(cx, cy, R + 9, '#7fd4ff'); ctx.globalAlpha = 1; }
    const s = l.R / l.first;
    if (s >= 0.03) town(l.x, l.y, (s * l.tall) / 190);

    // 地
    const cut = v.cut;
    disc(cx, cy, R, l.e > 0.6 ? '#c93d22' : SOIL);
    if (l.e < 0.6) {
      ctx.save(); ctx.globalAlpha = 1 - smooth(l.e, 0.1, 0.3); ctx.fillStyle = '#8d2314';
      for (let i = 0; i < 26; i++) { const x = l.x + (((i * 197) % 1500) - 560) * s, y = l.y + (46 + ((i * 131) % 420)) * s; ctx.beginPath(); ctx.ellipse(x, y, (6 + (i % 4) * 4) * s, (4 + (i % 3) * 2) * s, i, 0, 7); ctx.fill(); }
      ctx.restore();
    }
    if (cut > 0) { ctx.save(); ctx.globalAlpha = 1; planet(cx, cy, R, cut); ctx.restore(); }
    const seen = smooth(l.e, 0.5, 0.62);
    if (seen > 0 && cut < 1) { ctx.globalAlpha = seen * (1 - cut); ctx.drawImage(globe, cx - R, cy - R, R * 2, R * 2); ctx.globalAlpha = 1; }
    if (l.e < 0.7) { ctx.globalAlpha = 1 - smooth(l.e, 0.5, 0.7); ctx.beginPath(); ctx.arc(cx, cy, R - 4, -Math.PI / 2 - Math.min(1, (W * 2) / R), -Math.PI / 2 + Math.min(1, (W * 2) / R)); ctx.lineWidth = mix(14, 4, l.e); ctx.strokeStyle = GRASS; ctx.stroke(); ctx.globalAlpha = 1; }

    const o = hinge(v.zoom), far = Math.hypot(W, H) * 1.6;
    const chord = (dip: number) => 2 * R * Math.sin(rad(Math.max(dip, 0)));
    /** 指出去的一條線：會穿出地面的停在那裡，不會的飛出畫面 */
    const guess = (dip: number, len: number, who: string, color: string, shy: boolean, under = false) => {
      const inside = dip > 0.5 && chord(dip) < far;
      const end = ray(o, dip, (inside ? chord(dip) : far) * len, color, 4, [2, 9]);
      if (l.e < 0.97 || v.probe) return;
      if (inside) { dot(end.x, end.y, 6, color); if (!shy) label(who, Math.max(end.x + 14, o.x + 46), end.y - (dip < 8 ? 16 : 0), { color }); }
      else label(who, clamp(o.x + Math.cos(rad(dip)) * R * 1.35, 20, W - 26), Math.max(o.y + Math.sin(rad(dip)) * R * 1.35 + (under ? 20 : -18), top - 26), { color });
    };
    if (v.friend !== null && v.mine !== null && v.mineLen > 0) guess(v.friend, v.mineLen, '朋友', '#8fe3ff', Math.abs(v.friend - way.dip) < 5 || Math.abs(v.friend - v.mine) < 7, v.friend >= v.mine && v.friend - v.mine < 16);
    if (v.mine !== null && v.mineLen > 0) guess(v.mine, v.mineLen, '你', PINK, Math.abs(v.mine - way.dip) < 5, v.friend !== null && v.mine > v.friend && v.mine - v.friend < 16);
    // 差多少
    if (v.trueLen > 0.6 && v.mine !== null && Math.abs(v.mine - way.dip) > 3 && !v.probe) {
      ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, R * 0.42, rad(Math.min(v.mine, way.dip)), rad(Math.max(v.mine, way.dip))); ctx.closePath();
      ctx.globalAlpha = 0.34 * smooth(v.trueLen, 0.6, 1); ctx.fillStyle = PINK; ctx.fill(); ctx.globalAlpha = 1;
    }
    if (v.trueLen > 0) ray(o, way.dip, chord(way.dip) * v.trueLen, TRUE, 5);
    if (v.probe) {
      const end = ray(o, v.probe, v.probe > 0.5 ? chord(v.probe) : far, YELLOW, 4);
      if (v.probe > 0.5) { dot(end.x, end.y, 6, YELLOW); label(`往下 ${Math.round(v.probe)} 度，${(Math.round(exitKm(v.probe) / 100) * 100).toLocaleString('en-US')} 公里外`, end.x + 13, end.y + (end.y > cy ? 24 : -24), { color: YELLOW, size: 15 }); }
    }
    // 朋友的手：還沒揭曉時只露一點點，告訴你他指過了
    if (v.friend !== null && v.zoom < 0.02 && v.mine === null) {
      ctx.save(); ctx.globalAlpha = 0.9; const h = shoulder(0); ray(h, v.friend, l.tall * 0.95, '#8fe3ff', 5, [3, 9]);
      const a = rad(v.friend); label('朋友指這邊', h.x + Math.cos(a) * l.tall * 1.02, h.y + Math.sin(a) * l.tall * 1.02 + (v.friend < 0 ? -14 : 16), { size: 15, color: '#8fe3ff' }); ctx.restore();
    }
    person(ctx, l.x, l.y, l.tall, { arm: v.arm, time: v.time, mouth: mouth ?? (v.lost || v.zoom > 0.5 ? 'o' : 'line') });
    if (v.pin > 0) {
      const a = rad(way.dip), x = l.x + Math.cos(a) * chord(way.dip), y = l.y + Math.sin(a) * chord(way.dip), out = Math.atan2(y - cy, x - cx);
      dot(x, y, 8 * v.pin, YELLOW);
      label(goal, x + Math.cos(out) * 18, y + Math.sin(out) * 16, { size: 21 });
      label(here.name, l.x - 24, l.y - 24, { size: 15, align: 'right' });
    }
  }

  return { draw, setGoal, light, heaven, get dark() { return sun < -4; }, dipAt, lens, hinge, town, planet, dot, ray, label, face: FACE, insets(t: number, b: number) { top = t; bottom = b; }, get room() { return { top, bottom }; } };
}
export type Scene = ReturnType<typeof createScene>;
