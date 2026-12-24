/** NMS（非極大值抑制）：同一類的框，留信心最高的，跟它重疊太多的都丟掉。 */
export interface Box {
  /** 左上右下，照片的像素 */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  conf: number;
  cls: number;
}

export function iou(a: Box, b: Box): number {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  const both = w * h;
  return both / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - both);
}

/**
 * boxes 要先照信心由高到低排好。回傳跟 boxes 一樣長：
 *   自己的編號 → 留下來；別人的編號 → 被那個框吃掉；-1 → 信心不到 conf
 */
export function nms(boxes: Box[], conf: number, limit: number): Int32Array {
  const owner = new Int32Array(boxes.length).fill(-1);
  const kept: number[] = [];
  boxes.forEach((b, i) => {
    if (b.conf <= conf) return; // ultralytics 也是「大於」才算
    const eater = kept.find((k) => boxes[k].cls === b.cls && iou(boxes[k], b) > limit);
    owner[i] = eater ?? i;
    if (eater === undefined) kept.push(i);
  });
  return owner;
}
