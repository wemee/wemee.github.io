/** 版面與透視。戲台、標記、戲偶、手指點到哪一格，全部問這裡 */
import { COLS, ROWS, type Pos } from '../core';

export interface Layout {
  width: number;
  height: number;
  /** 直式：手機、直放的平板。台裙變成操作台 */
  tall: boolean;
  /** 手機橫放：只有三百多 px 高，屋頂和觀眾讓位 */
  short: boolean;
  cx: number;
  /** 台板後緣、前緣的 y，以及半寬 */
  back: number;
  front: number;
  halfBack: number;
  halfFront: number;
  /** 台口：兩根柱子的內緣、簾子的下緣、台裙的下緣 */
  mouth: { left: number; right: number; top: number; bottom: number };
  /** 龍柱多寬。0 是兩邊沒有空間，只留台框 */
  pillar: number;
  /** 屋頂最高點 */
  roof: number;
  /** 前排戲偶一個單位幾 px */
  unit: number;
}

export function layout(width: number, height: number): Layout {
  const tall = width / height < 0.95 || (width < 760 && height >= 560);
  const short = !tall && height < 560;
  const cx = width / 2;
  if (tall) {
    // 下面留給字幕、鑼和招式
    const desk = 218;
    const wide = width >= 600;
    const tile = Math.min((width - (wide ? 170 : 20)) / COLS, 120);
    const lip = 26;
    const front = height - desk - lip;
    const top = 60;
    // 高螢幕把台板拉深，矮螢幕（網址列佔掉一截）壓扁一點
    const depth = Math.min(Math.max((front - top) * 0.62, tile * 3.3), tile * 4.5);
    const back = front - depth;
    const halfFront = (tile * COLS) / 2;
    const lintel = Math.max(back - tile * 1.75, top + 62);
    const unit = tile / 104;
    const gap = wide ? 10 : 4;
    return {
      width, height, tall, short, cx, back, front, halfFront,
      halfBack: halfFront * 0.9,
      mouth: { left: cx - halfFront - gap, right: cx + halfFront + gap, top: lintel, bottom: front + lip },
      pillar: wide ? 40 * unit : 0,
      roof: ridge(lintel - 34, top - 6),
      unit,
    };
  }
  if (short) {
    const tile = Math.min((width - 340) / (COLS + 0.9), (height - 92) / 4.6);
    const front = height - 50;
    const top = 48;
    const back = Math.max(front - tile * 3.62, top + tile * 1.1);
    const halfFront = (tile * COLS) / 2;
    const unit = tile / 122;
    return {
      width, height, tall, short, cx, back, front, halfFront,
      halfBack: halfFront * 0.85,
      mouth: { left: cx - halfFront - tile * 0.2, right: cx + halfFront + tile * 0.2, top, bottom: front + tile * 0.62 },
      pillar: 46 * unit,
      roof: top,
      unit,
    };
  }
  const tile = Math.min((width - 520) / (COLS + 0.9), (height - 40) / 6.95, 190);
  const front = height - Math.max(tile * 1.12, 92);
  // 視窗比較方的時候（平板橫放）左右先頂到，多出來的高度分給台深和台口，不要全變成屋頂
  const spare = Math.max(0, height - 40 - tile * 6.95);
  const depth = tile * 3.62 + Math.min(spare * 0.5, tile * 1.1);
  const halfFront = (tile * COLS) / 2;
  const unit = tile / 122;
  const top = front - depth - tile * 1.12 - Math.min(spare * 0.2, tile * 0.5);
  return {
    width, height, tall, short, cx, front,
    back: front - depth,
    halfFront,
    halfBack: halfFront * 0.85,
    mouth: { left: cx - halfFront - tile * 0.2, right: cx + halfFront + tile * 0.2, top, bottom: front + tile * 0.62 },
    pillar: 46 * unit,
    // 右上角是網站選單，屋脊夠寬會碰到的時候就往下讓
    roof: Math.max(ridge(top - unit * 52, cx + tile * 2.4 > width - 360 ? 52 : 8), top - tile * 2.4),
    unit,
  };
}

/** 屋頂要從哪裡開始畫，脊上的龍才不會被切頭 */
const ridge = (eave: number, clear: number) => (clear + 0.2 * eave) / 1.2;

/** 台板座標 → 畫面。u 0～COLS、v 0～ROWS（格線），格子中心是 +0.5。scale：這個深度的大小比例 */
export function project(l: Layout, u: number, v: number): { x: number; y: number; scale: number } {
  const far = l.halfBack / l.halfFront;
  const s = 1 / (1 / far + (1 - 1 / far) * (v / ROWS));
  const y = l.back + ((l.front - l.back) * (s - far)) / (1 - far);
  return { x: l.cx + (u / COLS - 0.5) * 2 * l.halfFront * s, y, scale: s };
}

export function foot(l: Layout, p: Pos): { x: number; y: number; scale: number } {
  return project(l, p.x + 0.5, p.y + 0.56);
}

/** 畫面 → 台板座標 */
export function unproject(l: Layout, x: number, y: number): { u: number; v: number } {
  const far = l.halfBack / l.halfFront;
  const s = far + ((y - l.back) / (l.front - l.back)) * (1 - far);
  const v = (ROWS * (1 / s - 1 / far)) / (1 - 1 / far);
  return { u: ((x - l.cx) / (2 * l.halfFront * s) + 0.5) * COLS, v };
}

/** 一格地板的四個角，inset 往內縮幾成 */
export function quad(l: Layout, p: Pos, inset = 0): { x: number; y: number }[] {
  return [
    project(l, p.x + inset, p.y + inset),
    project(l, p.x + 1 - inset, p.y + inset),
    project(l, p.x + 1 - inset, p.y + 1 - inset),
    project(l, p.x + inset, p.y + 1 - inset),
  ];
}
