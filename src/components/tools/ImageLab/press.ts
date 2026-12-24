/**
 * 那把紅色 C 型夾，和牆上掛的是同一支。只負責畫，不管狀態從哪來，也不碰 DOM。
 *
 * 一律用「直立」的座標畫：夾子開口朝左、螺桿從上面往下鎖，照片被夾在中間。
 * 手機上整支順時針躺下來（螺桿朝右、往左推就變緊），只有照片和刻度的字要自己轉正。
 */
export interface PressState {
  lying: boolean;
  /** 夾口開多大，1＝原始檔案的大小 */
  gap: number;
  /** 照片剛放進來時的彈跳，平常是 0 */
  wobble: number;
  /** 0～1，過了極限之後壓得多過頭 */
  strain: number;
  photo: CanvasImageSource | null;
  photoSize: { w: number; h: number };
  /** 刻度：在 gap 的哪裡、寫什麼 */
  ticks: { at: number; label: string }[];
  /** 從這裡以下就看得出差別 */
  limit: number | null;
  /** 滑鼠在上面或正在拉 */
  hot: boolean;
}

const RED = '#e2321f', RED_DARK = '#8f1d10', RED_LIGHT = '#ff7b66', RED_GROOVE = '#b32416';
const STEEL = '#c3c7d0', STEEL_DARK = '#7d8291', STEEL_LIGHT = '#eceef2', STEEL_LINE = '#5d6170';
const INK = '#1c1a2b';

/** 夾口全開是原始大小的幾倍。HEIC 轉 JPG 有時會變胖，要留一點空間 */
export const MAX_GAP = 1.16;
/** 原始大小的照片有多高 */
const FULL = 236;
const ANVIL = 560; // 下面那塊不動的
const CX = 156; // 夾頭中心線
const ROD = 372;
const PAD = 58; // 夾頭半寬
const SPINE = 318;
const ARM_TOP = 204;

const BACK = 64; // 夾子背的寬度，刻度刻在上面
/**
 * 整支夾子佔的範圍（直立時）。躺在手機上時不留把手完全拉開的位置，
 * 讓它暫時伸出螢幕，換夾口大一點、拇指比較好對。
 */
const box = (lying: boolean) => {
  const y = ANVIL - FULL * (lying ? 0.62 : MAX_GAP) - ROD - 20;
  return { x: lying ? 6 : 0, y, w: SPINE + BACK + (lying ? 4 : 18), h: 664 - y };
};

type G = CanvasRenderingContext2D;

const path = (g: G, points: [number, number, number][]) => {
  // 每個轉角自己的圓角
  g.beginPath();
  const n = points.length;
  const [lx, ly] = points[n - 1];
  g.moveTo((lx + points[0][0]) / 2, (ly + points[0][1]) / 2);
  points.forEach(([x, y, r], i) => {
    const [nx, ny] = points[(i + 1) % n];
    g.arcTo(x, y, nx, ny, r);
  });
  g.closePath();
};

const frame = (): [number, number, number][] => [
  [104, ARM_TOP, 10], [SPINE + BACK, ARM_TOP, 60], [SPINE + BACK, 652, 60], [104, 652, 10],
  [104, 602, 10], [SPINE, 602, 12], [SPINE, ARM_TOP + 50, 12], [104, ARM_TOP + 50, 10],
];

/** 螢幕座標 → 夾口開多大 */
export function gapAt(point: { x: number; y: number }, view: { width: number; height: number }, lying: boolean): number {
  const { k, ox, oy } = place(view, lying);
  const y = lying ? -(point.x - ox) / k : (point.y - oy) / k;
  return (ANVIL - y) / FULL;
}

function place(view: { width: number; height: number }, lying: boolean) {
  const BOX = box(lying);
  const [bw, bh] = lying ? [BOX.h, BOX.w] : [BOX.w, BOX.h];
  const k = Math.min(view.width / bw, view.height / bh);
  // 躺下時 (x, y) → (-y, x)
  const ox = lying ? view.width / 2 + (BOX.y + BOX.h / 2) * k : view.width / 2 - (BOX.x + BOX.w / 2) * k;
  const oy = lying ? view.height / 2 - (BOX.x + BOX.w / 2) * k : view.height / 2 - (BOX.y + BOX.h / 2) * k;
  return { k, ox, oy };
}

export function drawPress(g: G, view: { width: number; height: number }, s: PressState): void {
  const { k, ox, oy } = place(view, s.lying);
  const gap = Math.min(Math.max(s.gap, 0.012), MAX_GAP + 0.02) * FULL;
  const jaw = ANVIL - gap;

  g.save();
  g.translate(ox, oy);
  if (s.lying) g.rotate(Math.PI / 2);
  g.scale(k, k);

  const half = handle(jaw);
  const shadow = () => {
    g.save();
    g.fillStyle = 'rgb(28 26 43 / .13)';
    // 光永遠從螢幕的左上來，夾子躺下時影子的方向要轉回去
    g.translate(s.lying ? 16 : 14, s.lying ? -14 : 16);
    path(g, frame());
    g.fill();
    g.fillRect(CX - 13, jaw - ROD, 26, ROD);
    g.beginPath();
    g.roundRect(CX - half - 10, jaw - ROD - 6, half * 2 + 20, 24, 12);
    g.fill();
    g.restore();
  };
  shadow();
  rod(g, jaw, s);
  body(g, s);
  // 夾頭
  g.fillStyle = STEEL_DARK;
  g.beginPath();
  g.roundRect(CX - 22, jaw - 34, 44, 22, 8);
  g.fill();
  g.fillStyle = STEEL_LIGHT;
  g.fillRect(CX - 14, jaw - 34, 12, 20);
  plate(g, CX - PAD, jaw - 18, PAD * 2, 18, 5);
  // 下面那塊
  g.fillStyle = STEEL_DARK;
  g.fillRect(CX - 26, ANVIL + 12, 52, 34);
  g.fillStyle = STEEL;
  g.fillRect(CX - 26, ANVIL + 12, 34, 34);
  plate(g, CX - PAD, ANVIL, PAD * 2, 18, 5);
  g.restore();

  outline(g, k, ox, oy, s);
  if (s.photo) print(g, k, ox, oy, gap, s);
  clip(g, k, ox, oy, jaw, s);
}

function plate(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.fillStyle = STEEL_LINE;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.fillStyle = STEEL;
  g.beginPath();
  g.roundRect(x, y, w - 5, h - 5, r - 1);
  g.fill();
  g.fillStyle = STEEL_LIGHT;
  g.fillRect(x + 6, y + 3, w - 24, 3);
}

/** 一圈走 48：把手看起來多長，就是它轉到哪個角度 */
const handle = (jaw: number) => 30 + 52 * Math.abs(Math.cos((jaw / 48) * Math.PI * 2));

/** 螺桿和 T 型把手。桿子往下走的時候螺紋跟著轉，把手看起來就會一長一短 */
function rod(g: G, jaw: number, s: PressState) {
  const top = jaw - ROD;
  g.fillStyle = STEEL_DARK;
  g.fillRect(CX - 14, top, 28, ROD - 20);
  g.fillStyle = STEEL;
  g.fillRect(CX - 14, top, 20, ROD - 20);
  g.fillStyle = STEEL_LIGHT;
  g.fillRect(CX - 9, top, 5, ROD - 20);
  g.save();
  g.beginPath();
  g.rect(CX - 14, top + 26, 28, ROD - 46);
  g.clip();
  g.strokeStyle = STEEL_LINE;
  g.lineWidth = 2.4;
  g.beginPath();
  for (let y = top + 20; y < jaw; y += 11) {
    g.moveTo(CX - 15, y);
    g.lineTo(CX + 15, y + 8);
  }
  g.stroke();
  g.restore();
  const half = handle(jaw);
  g.fillStyle = STEEL_LINE;
  g.beginPath();
  g.roundRect(CX - 19, top - 14, 38, 44, 8);
  g.fill();
  g.fillStyle = STEEL;
  g.beginPath();
  g.roundRect(CX - 19, top - 14, 31, 40, 7);
  g.fill();
  const bar = s.hot ? 11 : 10;
  g.fillStyle = STEEL_LINE;
  g.beginPath();
  g.roundRect(CX - half, top - bar + 4, half * 2, bar * 2, bar);
  g.fill();
  g.fillStyle = s.hot ? '#ffc61a' : STEEL_LIGHT;
  g.beginPath();
  g.roundRect(CX - half, top - bar + 4, half * 2, bar * 1.35, bar * 0.67);
  g.fill();
  for (const side of [-1, 1]) {
    g.fillStyle = STEEL_LINE;
    g.beginPath();
    g.arc(CX + side * half, top + 4, 13, 0, 7);
    g.fill();
    g.fillStyle = s.hot ? '#ffc61a' : STEEL_LIGHT;
    g.beginPath();
    g.arc(CX + side * half - 2, top + 1.5, 9.5, 0, 7);
    g.fill();
  }
}

function body(g: G, s: PressState) {
  g.fillStyle = RED_DARK;
  g.save();
  g.translate(s.lying ? 5 : 5, s.lying ? -5 : 6);
  path(g, frame());
  g.fill();
  g.restore();
  g.fillStyle = RED;
  path(g, frame());
  g.fill();

  g.save();
  path(g, frame());
  g.clip();
  // 過了極限的那一段畫上警戒斜紋
  if (s.limit !== null) {
    const y = ANVIL - s.limit * FULL;
    g.fillStyle = INK;
    g.beginPath();
    g.rect(SPINE + BACK - 12, y, 8, ANVIL - y);
    g.fill();
    g.save();
    g.clip();
    g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.beginPath();
    for (let d = -20; d < ANVIL - y + 40; d += 13) {
      g.moveTo(SPINE + BACK - 20, y + d + 8);
      g.lineTo(SPINE + BACK, y + d - 8);
    }
    g.stroke();
    g.restore();
  }
  g.restore();

  g.lineCap = 'round';
  g.strokeStyle = RED_GROOVE;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(132, 628);
  g.lineTo(SPINE + 4, 628);
  g.stroke();
  g.beginPath();
  g.moveTo(200, ARM_TOP + 26);
  g.lineTo(SPINE + 4, ARM_TOP + 26);
  g.stroke();
  g.strokeStyle = RED_LIGHT;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(118, ARM_TOP + 7);
  g.lineTo(SPINE, ARM_TOP + 7);
  g.arc(SPINE + 4, ARM_TOP + 60, 53, -Math.PI / 2, -0.35);
  g.stroke();
  // 螺桿穿過去的那個套筒
  g.fillStyle = RED_DARK;
  g.beginPath();
  g.roundRect(CX - 34, ARM_TOP - 12, 68, 74, 8);
  g.fill();
  g.fillStyle = RED;
  g.beginPath();
  g.roundRect(CX - 34, ARM_TOP - 12, 61, 68, 8);
  g.fill();
  g.fillStyle = RED_LIGHT;
  g.fillRect(CX - 26, ARM_TOP - 7, 42, 4);
  g.lineCap = 'butt';
}

/** 原本有多大，留一圈虛線 */
function outline(g: G, k: number, ox: number, oy: number, s: PressState) {
  const w = slabWidth(s, 1);
  g.save();
  g.translate(ox, oy);
  if (s.lying) g.rotate(Math.PI / 2);
  g.scale(k, k);
  g.strokeStyle = INK;
  g.globalAlpha = 0.55;
  g.lineWidth = 2 / Math.max(k, 0.5);
  g.setLineDash([9, 7]);
  g.strokeRect(CX - w / 2, ANVIL - FULL, w, FULL);
  g.restore();
}

/** 照片在「沿著夾頭」方向的寬度。太扁太長的照片就裁中間，不然塞不進夾口 */
function slabWidth(s: PressState, squash: number) {
  const { w, h } = s.photoSize;
  const aspect = s.lying ? h / w : w / h;
  const most = s.lying ? 1.02 : 1.22; // 躺下時上面就是文字，直的照片不能一路頂出去
  return FULL * Math.min(Math.max(aspect, 0.72), most) * (1 + 0.07 * (1 - squash));
}

/** 被夾扁的照片：一條一條畫，中間照夾口的厚度，兩邊像沙包一樣鼓出去 */
function print(g: G, k: number, ox: number, oy: number, gap: number, s: PressState) {
  const ratio = gap / FULL;
  const W = slabWidth(s, Math.min(ratio, 1));
  const bulge = gap + Math.min(Math.max(FULL - gap, 0) * 0.62, 104) * (1 + s.wobble * 0.5);
  const thick = (v: number) => {
    const d = Math.max(0, Math.abs(v) * W - PAD * 0.92) / Math.max(1, W / 2 - PAD * 0.92);
    const e = d * d * (3 - 2 * d);
    const crumple = s.strain * 8 * Math.sin(v * 37 + 1.7) * Math.sin(v * 13) * (0.3 + e);
    return Math.max(3, gap + (bulge - gap) * e + crumple);
  };
  const { w: pw, h: ph } = s.photoSize;
  const target = s.lying ? FULL / slabWidth(s, 1) : slabWidth(s, 1) / FULL; // 畫面上的寬 ÷ 高
  const cw = Math.min(pw, ph * target), ch = Math.min(ph, pw / target);
  const cx = (pw - cw) / 2, cy = (ph - ch) / 2;
  const mid = ANVIL - gap / 2;
  const N = 84;

  // 局部座標 (沿夾頭 v, 沿螺桿 u) → 螢幕
  const at = (v: number, u: number): [number, number] => {
    const x = CX + v, y = mid + u;
    return s.lying ? [ox - y * k, oy + x * k] : [ox + x * k, oy + y * k];
  };
  const edge = (grow: number, dx = 0, dy = 0) => {
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      const v = (i / N - 0.5);
      const [x, y] = at(v * (W + grow * 2), -thick(v) / 2 - grow);
      g.lineTo(x + dx, y + dy);
    }
    for (let i = N; i >= 0; i--) {
      const v = (i / N - 0.5);
      const [x, y] = at(v * (W + grow * 2), thick(v) / 2 + grow);
      g.lineTo(x + dx, y + dy);
    }
    g.closePath();
  };
  g.fillStyle = 'rgb(28 26 43 / .16)';
  edge(5, 6 * k, 8 * k);
  g.fill();
  g.fillStyle = '#fff';
  edge(5);
  g.fill();
  g.strokeStyle = 'rgb(28 26 43 / .28)';
  g.lineWidth = 1;
  g.stroke();

  g.save();
  edge(-1);
  g.clip();
  for (let i = 0; i < N; i++) {
    const v = (i + 0.5) / N - 0.5;
    const t = thick(v);
    const step = W / N;
    if (s.lying) {
      const [x, y] = at(v * W - step / 2, t / 2);
      g.drawImage(s.photo!, cx, cy + (i / N) * ch, cw, ch / N, x, y, t * k, step * k + 0.8);
    } else {
      const [x, y] = at(v * W - step / 2, -t / 2);
      g.drawImage(s.photo!, cx + (i / N) * cw, cy, cw / N, ch, x, y, step * k + 0.8, t * k);
    }
  }
  // 被夾住的地方比較暗
  const [ax, ay] = at(-PAD * 1.5, 0), [bx, by] = at(PAD * 1.5, 0);
  const shade = g.createLinearGradient(ax, ay, bx, by);
  const dark = 0.34 * Math.min(1, Math.max(0, 1 - ratio) * 1.3);
  shade.addColorStop(0, 'rgb(15 14 24 / 0)');
  shade.addColorStop(0.24, `rgb(15 14 24 / ${dark})`);
  shade.addColorStop(0.76, `rgb(15 14 24 / ${dark})`);
  shade.addColorStop(1, 'rgb(15 14 24 / 0)');
  g.fillStyle = shade;
  edge(0);
  g.fill();
  g.restore();
}

/** 跟著夾頭走的指標，和刻在夾子背上的刻度 */
function clip(g: G, k: number, ox: number, oy: number, jaw: number, s: PressState) {
  const at = (x: number, y: number): [number, number] => (s.lying ? [ox - y * k, oy + x * k] : [ox + x * k, oy + y * k]);
  g.fillStyle = g.strokeStyle = '#fff';
  g.lineWidth = Math.max(1.5, 2 * k);
  const size = Math.max(11, 12.5 * k);
  g.font = `800 ${size}px system-ui, sans-serif`;
  g.textAlign = s.lying ? 'center' : 'left';
  g.textBaseline = 'middle';
  for (const { at: t, label } of s.ticks) {
    const y = ANVIL - t * FULL;
    g.beginPath();
    g.moveTo(...at(SPINE, y));
    g.lineTo(...at(SPINE + (label ? 11 : 6), y));
    g.stroke();
    if (label) g.fillText(label, ...at(SPINE + (s.lying ? 25 : 14), y));
  }
  // 指標從夾頭伸過去，壓在刻度上
  g.strokeStyle = STEEL_LINE;
  g.lineWidth = 7 * k;
  g.beginPath();
  g.moveTo(...at(CX + PAD - 6, jaw - 9));
  g.lineTo(...at(SPINE - 4, jaw - 9));
  g.lineTo(...at(SPINE - 4, jaw));
  g.stroke();
  g.fillStyle = INK;
  g.beginPath();
  g.moveTo(...at(SPINE + 12, jaw));
  g.lineTo(...at(SPINE - 8, jaw - 9));
  g.lineTo(...at(SPINE - 8, jaw + 9));
  g.fill();
}
