/** 畫在地上的直行箭頭，朝上，填滿 w×h */
export function arrowPath(w: number, h: number): Path2D {
  const p = new Path2D();
  const head = h * 0.46, stem = w * 0.15;
  p.moveTo(w / 2, 0);
  p.lineTo(w, head);
  p.lineTo(w / 2 + stem, head * 0.86);
  p.lineTo(w / 2 + stem * 0.86, h);
  p.lineTo(w / 2 - stem * 0.86, h);
  p.lineTo(w / 2 - stem, head * 0.86);
  p.lineTo(0, head);
  p.closePath();
  return p;
}
