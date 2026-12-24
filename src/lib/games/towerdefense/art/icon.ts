/** 桌邊和食譜上的小圖。原點在寬的一半、高 1/3 寬的地方，往下多留空間給影子。 */
import type { ItemKind } from '../types';
import { drawItem, drawSlipper } from './items';
import { TAU, sheet, type Ctx } from './pen';

const FIT: Record<ItemKind | 'slipper', { s: number; x: number; y: number }> = {
  soy: { s: 1.45, x: 0, y: 4 }, zapper: { s: 0.92, x: -6, y: 4 }, salt: { s: 1.36, x: 0, y: 17 }, chili: { s: 1.42, x: 0, y: 6 },
  sugar: { s: 1.3, x: 0, y: 6 }, fan: { s: 1.26, x: 0, y: 19 }, slipper: { s: 1, x: 0, y: 0 },
};

/** outline 是還沒湊到的菜，像著色本一樣只描線；shape 不畫影子，給剪影用 */
export type Look = 'full' | 'outline' | 'shape';

export function paintIcon(g: Ctx, kind: ItemKind | 'slipper', look: Look = 'full') {
  const { width, height } = g.canvas;
  const { s, x, y } = FIT[kind];
  const k = width / 126;
  const item = (c: Ctx) => {
    c.setTransform(k, 0, 0, k, width / 2, width / 3);
    if (kind === 'slipper') drawSlipper(c, 0, 0, 72, 0.5, 5);
    else drawItem(c, { kind, x, y, level: 0, t: 1.4, scale: s, charge: 1, left: 1, angle: 2.5, bare: look !== 'full' });
  };
  if (look !== 'outline') return item(g);

  const [shape, body] = sheet(width, height);
  item(body);
  const tint = (color: string, mode: GlobalCompositeOperation) => {
    const [c, t] = sheet(width, height);
    t.drawImage(shape, 0, 0);
    t.globalCompositeOperation = mode;
    t.fillStyle = color;
    t.fillRect(0, 0, width, height);
    t.globalCompositeOperation = 'destination-in';
    t.drawImage(shape, 0, 0);
    return c;
  };
  g.setTransform(1, 0, 0, 1, 0, 0);
  const line = tint('#a8483c', 'source-in');
  for (let i = 0; i < 16; i++) g.drawImage(line, Math.cos((i / 16) * TAU) * 1.5 * k, Math.sin((i / 16) * TAU) * 1.5 * k);
  g.drawImage(tint('#fffaf0', 'source-in'), 0, 0);
  g.globalAlpha = 0.36;
  g.drawImage(tint('#d0705a', 'color'), 0, 0);
  g.globalAlpha = 1;
}
