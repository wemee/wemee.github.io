/** 螢光幕的筆法：示波器零件和首頁的預覽共用。只拿 2D context 畫，不碰 DOM。 */

type G = CanvasRenderingContext2D;

export const GLASS = '#04130e';
export const BEAM = '#82ffb6';
export const GUESS = '#ffb52e';

/** 描一次路徑，外面兩圈光暈、中間一條亮芯 */
export function glowStroke(g: G, path: () => void, color: string = BEAM, width = 2, glow = 1) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = g.lineCap = 'round';
  g.strokeStyle = color;
  const base = g.globalAlpha;
  g.beginPath();
  path();
  for (const [w, a] of [[width * 5.2 + 3, 0.09 * glow], [width * 2.5 + 1, 0.2 * glow], [width, 0.95]]) {
    g.globalAlpha = base * a;
    g.lineWidth = w;
    g.stroke();
  }
  g.restore();
}

/** 發光的點。光暈用漸層淡到零，畫在淺色面板上才不會變成一圈一圈的盤子 */
export function glowDot(g: G, x: number, y: number, r: number, color: string = BEAM, glow = 1) {
  g.save();
  const base = g.globalAlpha;
  const far = r * 3.4;
  const halo = g.createRadialGradient(x, y, r * 0.6, x, y, far);
  halo.addColorStop(0, color);
  // 用同色的全透明收尾；直接寫 transparent 是透明的黑，會在淺色面板上暈出一圈髒
  halo.addColorStop(1, /^#[\da-f]{6}$/i.test(color) ? `${color}00` : 'transparent');
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(1, base * 0.42 * glow);
  g.fillStyle = halo;
  g.fillRect(x - far, y - far, far * 2, far * 2);
  g.globalAlpha = base;
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = base * 0.55;
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, r * 0.45, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** 刻度格：細格線，中間兩條軸上再加小刻度 */
export function graticule(g: G, x: number, y: number, w: number, h: number, cols: number, rows: number, color = 'rgb(130 255 182 / 0.15)') {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.beginPath();
  // 對齊到半個像素，線才不會糊成兩格寬
  const px = (n: number) => Math.round(n) + 0.5;
  for (let i = 1; i < cols; i++) {
    g.moveTo(px(x + (w * i) / cols), y);
    g.lineTo(px(x + (w * i) / cols), y + h);
  }
  for (let i = 1; i < rows; i++) {
    g.moveTo(x, px(y + (h * i) / rows));
    g.lineTo(x + w, px(y + (h * i) / rows));
  }
  const cx = x + (w * Math.floor(cols / 2)) / cols;
  const cy = y + (h * Math.floor(rows / 2)) / rows;
  for (let i = 1; i < cols * 5; i++) {
    g.moveTo(px(x + (w * i) / cols / 5), cy - 3);
    g.lineTo(px(x + (w * i) / cols / 5), cy + 4);
  }
  for (let i = 1; i < rows * 5; i++) {
    g.moveTo(cx - 3, px(y + (h * i) / rows / 5));
    g.lineTo(cx + 4, px(y + (h * i) / rows / 5));
  }
  g.stroke();
  g.restore();
}

/**
 * 開機與關機的樣子。warm 0＝全暗、1＝正常。
 * 開：先一個點，拉成橫線，再往上下撐開。關機走同一條路倒回來，就是老電視縮成一點的樣子。
 */
export function tubeShape(warm: number): { sx: number; sy: number; light: number } {
  if (warm >= 1) return { sx: 1, sy: 1, light: 1 };
  if (warm <= 0) return { sx: 0, sy: 0, light: 0 };
  const ease = (t: number) => 1 - (1 - t) ** 3;
  const wide = ease(Math.min(1, warm / 0.4));
  const tall = ease(Math.max(0, (warm - 0.34) / 0.66));
  return { sx: Math.max(0.012, wide), sy: Math.max(0.012, tall), light: 1 + (1 - tall) * 0.9 };
}

/** 在一塊螢幕範圍裡畫 inside，套上開關機的縮放。inside 用的座標不變 */
export function tube(g: G, box: { x: number; y: number; w: number; h: number }, warm: number, inside: () => void) {
  if (warm <= 0) return;
  const { sx, sy } = tubeShape(warm);
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  if (warm < 1) {
    g.translate(cx, cy);
    g.scale(sx, sy);
    g.translate(-cx, -cy);
  }
  inside();
  g.restore();
  // 還沒撐開時，所有的光擠在一條線上，特別亮
  if (warm < 0.75) {
    g.save();
    g.globalAlpha = 1 - warm / 0.75;
    glowStroke(g, () => {
      g.moveTo(cx - (box.w / 2) * sx * 0.94, cy);
      g.lineTo(cx + (box.w / 2) * sx * 0.94, cy);
    }, '#d9ffe9', 2.4);
    g.restore();
  }
}
