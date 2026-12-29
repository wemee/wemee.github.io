/**
 * 地圖：遠看是 297 萬根桿子點出來的臺灣，拉近變成一根一根，再近就落在航照上。
 * 只負責畫和回報點到哪裡；現在打到第幾碼、要說什麼都在 index.ts。
 *
 * Leaflet 管底圖、拖曳和縮放，桿子與格線是疊在上面的一張 canvas，每次 move 整張重畫，
 * 所以縮放動畫一律走 flyTo（會一直送 move），不用 Leaflet 那種先用 CSS 拉大再補的。
 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { reducedMotion } from '@/lib/kit';
import { BLOCKS, BLOCK_H, BLOCK_W, LETTERS, codeAt, rectOf, toGrid, toLatLng, toUV, type LatLng, type Rect } from './grid';
import { find, loadFar, loadPoles, near, poleAt, type Pole, type Poles } from './pack';

const tile = (layer: string) => `https://wmts.nlsc.gov.tw/wmts/${layer}/default/GoogleMapsCompatible/{z}/{y}/{x}`;
/** 底下是航照。馬祖沒有航照，改用電子地圖 */
const layerAt = (at: LatLng) => (at.lat > 25.8 ? 'EMAP' : 'PHOTO2');
const EQUATOR = 40075016.7;
const GLOW = '255,198,72';
/** 切到第幾碼會換一層鏡頭 */
export const STOPS = [0, 1, 5, 7, 9] as const;
export const stopOf = (length: number) => STOPS.findLast((n) => n <= length)!;

const mercX = (lng: number) => (lng + 180) / 360;
const mercY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
/** a 是 0、b 是 1，中間平滑 */
const ramp = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface Scene {
  /** 打到哪裡 */
  code: string;
  /** 格子畫哪一層。打完一段、還沒起飛時，要留在上一層讓人看到兩條交在哪裡 */
  level?: number;
  /** 停在哪根桿子 */
  pole?: Pole;
  me?: LatLng & { accuracy: number };
}

export function startMap(el: HTMLElement, onPick: (code: string) => void, onGrab: () => void) {
  const map = L.map(el, {
    center: [23.6, 120.75], zoom: 7, minZoom: 5.5, maxZoom: 21, zoomSnap: 0,
    zoomControl: false, scrollWheelZoom: false, doubleClickZoom: false, zoomAnimation: false, keyboard: false,
    maxBounds: [[20, 116.5], [28, 124.5]],
  });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('桿位：<a href="https://data.gov.tw/dataset/33305">台電</a>');
  let layer = 'PHOTO2';
  const photo = L.tileLayer(tile(layer), { minZoom: 14, maxZoom: 21, maxNativeZoom: 19, attribution: '底圖：<a href="https://maps.nlsc.gov.tw/">國土測繪中心</a>' }).addTo(map);
  // 路名另外疊一層，停在 18 級放大：再往下會冒出滿地的門牌號碼。貼到桿子腳邊時畫面裡只剩幾戶，才換成 19 級
  const names = L.tileLayer(tile('EMAP2'), { minZoom: 14, maxZoom: 21, maxNativeZoom: 18, className: 'names' }).addTo(map);

  const canvas = document.createElement('canvas');
  canvas.className = 'ink';
  el.append(canvas);
  const ctx = canvas.getContext('2d')!;

  let scene: Scene = { code: '' };
  const far = new Map<string, { image: HTMLCanvasElement; middle: [number, number]; density: Uint8Array }>();
  const loaded = new Map<string, { poles: Poles; image: HTMLCanvasElement }>();
  const failed = new Set<string>();

  /* ---------- 資料 ---------- */

  function picture(width: number, height: number, alpha: (col: number, row: number) => number) {
    const image = document.createElement('canvas');
    [image.width, image.height] = [width, height];
    const pen = image.getContext('2d')!, data = pen.createImageData(width, height);
    const [r, g, b] = GLOW.split(',').map(Number);
    for (let col = 0; col < width; col++) {
      for (let row = 0; row < height; row++) {
        // 圖往下長，格子往北數
        data.data.set([r, g, b, alpha(col, row)], ((height - 1 - row) * width + col) * 4);
      }
    }
    pen.putImageData(data, 0, 0);
    return image;
  }

  /** 金門的 50–99 接在 00 的西邊，畫的時候要先轉過去 */
  const shiftOf = (letter: string) => -BLOCKS[letter].west / 800;

  const ready = loadFar().then((all) => {
    for (const [letter, density] of all) {
      const shift = shiftOf(letter);
      const at = (col: number, row: number) => density[((col - shift + 100) % 100) * 100 + row];
      let n = 0, x = 0, y = 0;
      for (let col = 0; col < 100; col++) for (let row = 0; row < 100; row++) { const d = at(col, row); n += d; x += d * col; y += d * row; }
      far.set(letter, { density, image: picture(100, 100, (c, r) => { const d = at(c, r); return d && Math.min(255, 105 + d * 1.5); }), middle: [(x / n + 0.5) * 800 + BLOCKS[letter].west, (y / n + 0.5) * 500] });
    }
    paint();
  });

  async function load(letter: string): Promise<Poles | undefined> {
    const had = loaded.get(letter);
    if (had) return had.poles;
    try {
      const poles = await loadPoles(letter);
      const heat = new Uint8Array(800 * 500), shift = shiftOf(letter) * 8;
      for (const [sheet, [from, to]] of poles.sheets) {
        const col = Math.floor(sheet / 100) * 8, row = (sheet % 100) * 5;
        for (let i = from; i < to; i++) heat[((col + Math.floor(poles.cells[i] / 500) + shift) % 800) * 500 + row + Math.floor((poles.cells[i] % 50) / 10)]++;
      }
      loaded.set(letter, { poles, image: picture(800, 500, (c, r) => { const n = heat[c * 500 + r]; return n && Math.min(255, 130 + n * 22); }) });
      failed.delete(letter);
      paint();
      return poles;
    } catch {
      failed.add(letter);
      return undefined;
    }
  }

  /* ---------- 畫 ---------- */

  let W = 0, H = 0;
  function resize() {
    if (W === el.clientWidth && H === el.clientHeight) return;
    const dpr = Math.min(3, devicePixelRatio || 1);
    [W, H] = [el.clientWidth, el.clientHeight];
    [canvas.width, canvas.height] = [Math.round(W * dpr), Math.round(H * dpr)];
    map.invalidateSize({ animate: false, pan: false });
    paint();
  }

  let queued = 0;
  function paint() {
    queued ||= requestAnimationFrame(() => { queued = 0; draw(); });
  }

  interface Frame { scale: number; left: number; top: number; mpp: number }
  const frame = (): Frame => {
    const c = map.getCenter(), scale = 256 * 2 ** map.getZoom();
    return { scale, left: mercX(c.lng) * scale - W / 2, top: mercY(c.lat) * scale - H / 2, mpp: (Math.cos((c.lat * Math.PI) / 180) * EQUATOR) / scale };
  };
  const place = (f: Frame, at: LatLng): [number, number] => [mercX(at.lng) * f.scale - f.left, mercY(at.lat) * f.scale - f.top];

  /** 塊內公尺 → 畫面的仿射。以 (u, v) 為中心取切線，畫面裡的誤差不到一個像素 */
  type Affine = [number, number, number, number, number, number];
  function lens(f: Frame, letter: string, u: number, v: number): Affine {
    const d = 2000, [x0, y0] = place(f, toLatLng(letter, u - d, v)), [x1, y1] = place(f, toLatLng(letter, u + d, v));
    const [x2, y2] = place(f, toLatLng(letter, u, v - d)), [x3, y3] = place(f, toLatLng(letter, u, v + d));
    const [a, b, c, e] = [(x1 - x0) / (2 * d), (y1 - y0) / (2 * d), (x3 - x2) / (2 * d), (y3 - y2) / (2 * d)];
    const [x, y] = place(f, toLatLng(letter, u, v));
    return [a, b, c, e, x - a * u - c * v, y - b * u - e * v];
  }
  const at = (m: Affine, u: number, v: number): [number, number] => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];

  /** 畫面蓋到這一塊的哪裡（塊內公尺），沒蓋到就是 undefined */
  function seen(m: Affine, letter: string) {
    const det = m[0] * m[3] - m[1] * m[2], { west } = BLOCKS[letter];
    const us: number[] = [], vs: number[] = [];
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
      const [p, q] = [x - m[4], y - m[5]];
      us.push((m[3] * p - m[2] * q) / det);
      vs.push((m[0] * q - m[1] * p) / det);
    }
    const box = { u0: Math.max(west, Math.min(...us)), u1: Math.min(west + BLOCK_W, Math.max(...us)), v0: Math.max(0, Math.min(...vs)), v1: Math.min(BLOCK_H, Math.max(...vs)) };
    return box.u0 < box.u1 && box.v0 < box.v1 ? box : undefined;
  }

  function texture(m: Affine, letter: string, image: HTMLCanvasElement, alpha: number) {
    if (alpha <= 0) return;
    const { west } = BLOCKS[letter], sx = BLOCK_W / image.width, sy = BLOCK_H / image.height;
    ctx.save();
    ctx.globalAlpha = alpha;
    const [x, y] = at(m, west, BLOCK_H);
    ctx.transform(m[0] * sx, m[1] * sx, -m[2] * sy, -m[3] * sy, x, y);
    ctx.drawImage(image, 0, 0);
    ctx.restore();
  }

  function trace(m: Affine, r: Rect) {
    const p = [at(m, r.u, r.v), at(m, r.u + r.w, r.v), at(m, r.u + r.w, r.v + r.h), at(m, r.u, r.v + r.h)];
    ctx.moveTo(...p[0]);
    for (const q of p.slice(1)) ctx.lineTo(...q);
    ctx.closePath();
  }

  const FONT = '"Plate", "Helvetica Neue", Arial, "Noto Sans TC", sans-serif';
  function text(s: string, x: number, y: number, size: number, color: string, weight = 700) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, size * 0.2);
    ctx.strokeStyle = 'rgba(8,13,22,.85)';
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
  }

  /** 這一層要怎麼切：直的幾刀、橫的幾刀、邊上寫什麼 */
  function cuts(stop: number): { cols: string[]; rows: string[] } | undefined {
    if (stop === 1) return { cols: [...'0123456789'].map((d) => `${d}0`), rows: [...'0123456789'].map((d) => `${d}0`) };
    if (stop === 5) return { cols: [...'ABCDEFGH'], rows: [...'ABCDE'] };
    if (stop === 7) return { cols: [...'0123456789'], rows: [...'0123456789'] };
    return undefined;
  }

  function draw() {
    if (!W || !H) return;
    const dpr = canvas.width / W, f = frame(), { mpp } = f, { code } = scene;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const pane = map.getPane('tilePane')!, light = 1 - ramp(mpp, 3, 9);
    pane.style.opacity = String(light);

    const views = LETTERS.flatMap((letter) => {
      const west = BLOCKS[letter].west;
      // 切線取在這一塊裡離畫面中心最近的地方，兩塊交界的兩側才都準
      const c = toUV(letter, map.getCenter());
      const m = lens(f, letter, clamp(c.u, west, west + BLOCK_W), clamp(c.v, 0, BLOCK_H)), box = seen(m, letter);
      return box ? [{ letter, m, box }] : [];
    });

    /* 桿子 */
    for (const { letter, m, box } of views) {
      const fine = loaded.get(letter), rough = far.get(letter);
      const single = fine ? 1 - ramp(mpp, 7, 12) : 0, coarse = fine ? ramp(mpp, 150, 420) : 1;
      const faint = fine ? 1 : 0.35 + 0.65 * ramp(mpp, 150, 500);
      if (rough) texture(m, letter, rough.image, coarse * faint * ramp(mpp, 3, 12));
      if (fine) texture(m, letter, fine.image, (1 - coarse) * (1 - single));
      if (fine && single > 0) dots(m, box, fine.poles, single, mpp);
    }

    /* 格子 */
    const stop = scene.level ?? stopOf(code.length);
    if (stop === 0) {
      ctx.strokeStyle = 'rgba(190,215,255,.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const { letter, m } of views) if (BLOCKS[letter].zone === 121) trace(m, rectOf(letter));
      ctx.stroke();
      const size = clamp(25000 / mpp, 14, 54);
      for (const { letter, m } of views) {
        const spot = far.get(letter)?.middle;
        if (spot) text(letter, ...at(m, ...spot), 'XYZSWCA'.includes(letter) ? size * 0.72 : size, '#fff');
      }
    } else {
      const own = views.find((v) => v.letter === code[0]);
      if (own) grid(own.m, stop, code, mpp);
    }

    /* 停住的那根與我 */
    if (scene.pole && mpp < 6) {
      const v = views.find((w) => w.letter === scene.pole!.letter);
      if (v) {
        const [x, y] = at(v.m, scene.pole.u, scene.pole.v);
        ring(x, y, 15, '#e2321f', 4);
        ring(x, y, 19, '#fff', 2);
      }
    }
    if (scene.me) {
      const [x, y] = place(f, scene.me);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(9, scene.me.accuracy / mpp), 0, 7);
      ctx.fillStyle = 'rgba(64,150,255,.16)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, 7);
      ctx.fillStyle = '#2f8bff';
      ctx.fill();
      ring(x, y, 8, '#fff', 3);
    }
  }

  function ring(x: number, y: number, r: number, color: string, width: number) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function dots(m: Affine, box: { u0: number; u1: number; v0: number; v1: number }, poles: Poles, alpha: number, mpp: number) {
    const r = clamp(2.2 / Math.sqrt(mpp), 0.8, 5.5), { west } = BLOCKS[poles.letter];
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const pass of r > 2 ? ['rgba(10,14,22,.8)', `rgb(${GLOW})`] : [`rgb(${GLOW})`]) {
      const size = pass.startsWith('rgba') ? r + 1.6 : r;
      ctx.fillStyle = pass;
      ctx.beginPath();
      for (let col = Math.floor((box.u0 - 120) / 800); col <= (box.u1 + 120) / 800; col++) {
        if (col * 800 < west || col * 800 >= west + BLOCK_W) continue;
        for (let row = Math.max(0, Math.floor((box.v0 - 120) / 500)); row <= Math.min(99, (box.v1 + 120) / 500); row++) {
          const sheet = ((col + 100) % 100) * 100 + row, [from, to] = poles.sheets.get(sheet) ?? [0, 0];
          for (let i = from; i < to; i++) {
            const p = poleAt(poles, sheet, i), [x, y] = at(m, p.u, p.v);
            if (r > 2) { ctx.moveTo(x + size, y); ctx.arc(x, y, size, 0, 7); } else ctx.rect(x - size, y - size, size * 2, size * 2);
          }
        }
      }
      ctx.fill();
    }
    ctx.restore();
  }

  function grid(m: Affine, stop: number, code: string, mpp: number) {
    const parent = rectOf(code.slice(0, stop)), px = parent.w / mpp;
    // 外面壓暗，眼睛才會留在這一格裡
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    trace(m, parent);
    ctx.fillStyle = `rgba(6,10,18,${stop === 9 ? 0.18 : 0.5})`;
    ctx.fill('evenodd');

    const cut = cuts(stop);
    const x1 = stop === 1 ? 3 : stop + 1;
    const typedX = code.length > stop, typedY = code.length > x1;
    const here = rectOf(code);
    if (cut && px > 120) {
      const { cols, rows } = cut, dw = parent.w / cols.length, dh = parent.h / rows.length;
      ctx.beginPath();
      for (let i = 1; i < cols.length; i++) { ctx.moveTo(...at(m, parent.u + i * dw, parent.v)); ctx.lineTo(...at(m, parent.u + i * dw, parent.v + parent.h)); }
      for (let i = 1; i < rows.length; i++) { ctx.moveTo(...at(m, parent.u, parent.v + i * dh)); ctx.lineTo(...at(m, parent.u + parent.w, parent.v + i * dh)); }
      ctx.strokeStyle = stop === 1 ? 'rgba(190,215,255,.22)' : 'rgba(255,255,255,.5)';
      ctx.lineWidth = 1;
      ctx.stroke();

      if (typedX) {
        ctx.fillStyle = `rgba(${GLOW},.34)`;
        ctx.beginPath();
        // 只剩一兩個像素寬也要看得到
        const thin = Math.max(0, 5 * mpp - here.w) / 2;
        trace(m, { ...parent, u: here.u - thin, w: here.w + thin * 2 });
        ctx.fill();
        if (typedY) {
          const flat = Math.max(0, 5 * mpp - here.h) / 2;
          ctx.beginPath();
          trace(m, { ...parent, v: here.v - flat, h: here.h + flat * 2 });
          ctx.fill();
        }
      }
      // 邊上的字：往東數寫下面，往北數寫左邊；輪到哪一邊，哪一邊亮
      const size = clamp(px / cols.length / 2.1, 11, 20), gap = size * 0.95;
      const skip = px / cols.length < 24 ? 2 : 1;
      cols.forEach((s, i) => {
        if (i % skip) return;
        const [x, y] = at(m, parent.u + (stop === 1 ? i : i + 0.5) * dw, parent.v);
        text(s, x, y + gap, size, typedX ? 'rgba(255,255,255,.45)' : '#fff');
      });
      rows.forEach((s, i) => {
        const [x, y] = at(m, parent.u, parent.v + (stop === 1 ? i : i + 0.5) * dh);
        text(s, x - gap, y, size, typedX && !typedY ? '#fff' : 'rgba(255,255,255,.45)');
      });
      if (typedX) { const [x, y] = at(m, here.u + here.w / 2, parent.v); text(code.slice(stop, x1), x, y + gap, size * 1.7, `rgb(${GLOW})`); }
      if (typedY) { const [x, y] = at(m, parent.u, here.v + here.h / 2); text(code.slice(x1), x - gap, y, size * 1.7, `rgb(${GLOW})`); }
    }
    ctx.beginPath();
    trace(m, parent);
    ctx.strokeStyle = `rgb(${GLOW})`;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  /* ---------- 鏡頭 ---------- */

  /** also：除了那一格，還要一起入鏡的點（離格子有點遠的桿子、你自己） */
  function shot(code: string, also: LatLng[] = []): { center: LatLng; zoom: number } {
    const stop = stopOf(code.length);
    let center = { lat: 23.62, lng: 120.72 }, w = 285000, h = 412000;
    if (stop) {
      const r = rectOf(code.slice(0, stop));
      center = toLatLng(r.letter, r.u + r.w / 2, r.v + r.h / 2);
      [w, h] = stop === 9 ? [64, 64] : [r.w * 1.24, r.h * 1.26];
      if (also.length) {
        const all = [center, ...also], lats = all.map((p) => p.lat), lngs = all.map((p) => p.lng);
        const [s, n, e, o] = [Math.min(...lats), Math.max(...lats), Math.max(...lngs), Math.min(...lngs)];
        center = { lat: (s + n) / 2, lng: (e + o) / 2 };
        w = Math.max(w, (e - o) * 111320 * Math.cos((s * Math.PI) / 180) * 1.35 + 20);
        h = Math.max(h, (n - s) * 111320 * 1.35 + 20);
      }
    }
    // 直的畫面，標題和按鈕排在最上面一條，內容往下讓；鍵盤出來、地圖很矮時那一條會收掉
    const top = matchMedia('(max-width: 859px)').matches && H >= 200 && H > W * 0.55 ? 50 : 0;
    // 往東的刻度寫在格子下面，不要被資料來源那行蓋住
    const bottom = stop && stop < 9 ? 30 : 0;
    const mpp = Math.max(w / W, h / (H - top - bottom));
    center = { lat: center.lat + (((top - bottom) / 2) * mpp) / 111000, lng: center.lng };
    return { center, zoom: clamp(Math.log2((Math.cos((center.lat * Math.PI) / 180) * EQUATOR) / 256 / mpp), 5.5, 20.4) };
  }

  /** 先把落點的航照要來，落地時才不會是黑的 */
  function warm({ center, zoom }: { center: LatLng; zoom: number }) {
    if (zoom < 14.5) return;
    const z = Math.min(19, Math.round(zoom)), n = 2 ** z, half = 2 ** (z - zoom) / 512;
    const [cx, cy] = [mercX(center.lng) * n, mercY(center.lat) * n];
    for (let x = Math.floor(cx - W * half); x <= cx + W * half; x++) {
      for (let y = Math.floor(cy - H * half); y <= cy + H * half; y++) new Image().src = L.Util.template(tile(layerAt(center)), { x, y, z });
    }
  }

  let goal: [string, LatLng[]] = ['', []];
  /** 使用者自己拖過、縮放過，畫面就歸他管，改尺寸時不要拉回 goal */
  let touched = false;
  let turned: ReturnType<typeof setTimeout> | undefined;
  function go(code: string, seconds = 1.5, also: LatLng[] = []): Promise<void> {
    clearTimeout(turned);
    touched = false;
    // 鍵盤一出來地圖就變矮，要先量新的大小再算鏡頭
    resize();
    goal = [code, also];
    const to = shot(code, also);
    warm(to);
    map.stop();
    return new Promise((done) => {
      // 切到別的分頁時 flyTo 會停住，不能讓等它的人一直等
      const timer = setTimeout(finish, seconds * 1000 + 1500);
      function finish() { clearTimeout(timer); map.off('moveend', finish); done(); }
      if (reducedMotion() || seconds === 0) { map.setView(to.center, to.zoom, { animate: false }); return finish(); }
      map.once('moveend', finish);
      map.flyTo(to.center, to.zoom, { duration: seconds, easeLinearity: 0.25 });
    });
  }

  const zoomBy = (d: number) => {
    touched = true;
    const z = clamp(map.getZoom() + d, 5.5, 21);
    if (reducedMotion()) map.setZoom(z, { animate: false });
    else map.flyTo(map.getCenter(), z, { duration: 0.35 });
  };

  /* ---------- 點地圖 ---------- */

  /** 點到的地方，依現在看得多近，換成該有的那幾碼 */
  let picks = 0;
  async function pick(where: LatLng) {
    const mine = ++picks, was = scene.code;
    const { mpp } = frame();
    const reach = 26 * mpp;
    const g = toGrid(where);
    // 手機窄，一整塊字母就佔滿畫面：已經在這塊裡面就往下一層，不要再選一次同一個字母
    if (mpp > (g && g.letter === scene.code[0] ? 420 : 130)) {
      // 找附近有桿子的那一塊：重疊的海面、外海點下去才不會跑到空的一塊
      let best: { letter: string; far: number } | undefined;
      const f = frame(), [x, y] = place(f, where);
      for (const [letter, { density }] of far) {
        const { west } = BLOCKS[letter], m = lens(f, letter, west + BLOCK_W / 2, BLOCK_H / 2);
        for (let i = 0; i < 10000; i++) {
          if (!density[i]) continue;
          const u = Math.floor(i / 100) * 800 + 400, [p, q] = at(m, u >= BLOCK_W + west ? u - BLOCK_W : u, (i % 100) * 500 + 250);
          const d = Math.hypot(p - x, q - y);
          if (d < (best?.far ?? 60)) best = { letter, far: d };
        }
      }
      return best && onPick(best.letter);
    }
    if (!g) return;
    if (mpp > 6) {
      let best = { code: codeAt(g.letter, g.u, g.v, 5), far: Infinity };
      const density = far.get(g.letter)?.density;
      for (let i = 0; density && i < 10000; i++) {
        if (!density[i]) continue;
        const r = rectOf(g.letter + String(i).padStart(4, '0')), d = Math.hypot(r.u + 400 - g.u, r.v + 250 - g.v);
        if (d < best.far && d < Math.max(700, reach)) best = { code: g.letter + String(i).padStart(4, '0'), far: d };
      }
      return onPick(best.code);
    }
    const poles = mpp < 1.6 ? await load(g.letter) : undefined;
    // 等下載的時候又做了別的事，這一下就不算了
    if (mine !== picks || scene.code !== was) return;
    const hit = poles && near(poles, g.u, g.v, reach)[0];
    onPick(hit ? hit.pole.code : codeAt(g.letter, g.u, g.v, mpp > 0.9 ? 7 : 9));
  }

  map.on('zoom', () => { names.options.maxNativeZoom = map.getZoom() > 19.7 ? 19 : 18; });
  map.on('move zoom moveend', paint);
  map.on('moveend', () => {
    const next = layerAt(map.getCenter());
    if (next !== layer) photo.setUrl(tile((layer = next)));
  });
  map.on('click', (e) => void pick(e.latlng));
  const grab = () => { touched = true; onGrab(); };
  map.on('dragstart', grab);
  // 不聽 zoomstart：flyTo 自己也會觸發
  el.addEventListener('touchstart', (e) => { if (e.touches.length === 2) grab(); }, { passive: true });
  new ResizeObserver(() => {
    if (W === el.clientWidth && H === el.clientHeight) return;
    const center = map.getCenter();
    resize();
    if (touched) return void map.setView(center, map.getZoom(), { animate: false });
    // 轉手機、拉視窗：等停下來再把同一格擺回中間
    clearTimeout(turned);
    turned = setTimeout(() => void go(goal[0], 0.35, goal[1]), 250);
  }).observe(el);
  resize();
  const home = shot('');
  map.setView(home.center, home.zoom, { animate: false });

  return {
    ready,
    load,
    failed,
    go,
    zoomBy,
    leaflet: map,
    show(next: Scene) { scene = next; paint(); },
    /** 牌子上這一根在不在資料裡；undefined 是資料還沒載到 */
    find: async (code: string) => { const poles = await load(code[0]); return poles && { pole: find(poles, code), poles }; },
    get mpp() { return frame().mpp; },
  };
}
export type PoleMap = ReturnType<typeof startMap>;
