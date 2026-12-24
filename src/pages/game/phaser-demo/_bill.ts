/** 收據存成一張圖 */
interface Bill {
  time: string;
  rows: { label: string; hits: number; kind?: 'free' | 'off' }[];
  total: number;
  best: number;
  cups: string[];
  juice: string;
}

const INK = '#241326';
const MONO = 'ui-monospace, Menlo, "PingFang TC", "Microsoft JhengHei", monospace';

export function drawBill({ time, rows, total, best, cups, juice }: Bill): HTMLCanvasElement {
  const w = 1080;
  const row = 54;
  const top = 330;
  const h = top + rows.length * row + 420;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = juice;
  g.fillRect(0, 0, w, h);

  const left = 150, right = w - 150, edge = 90;
  g.beginPath();
  g.moveTo(edge, 70);
  g.lineTo(w - edge, 70);
  g.lineTo(w - edge, h - 90);
  const teeth = 30;
  for (let i = 0; i <= teeth; i++) g.lineTo(w - edge - ((w - edge * 2) * i) / teeth, h - 90 + (i % 2 ? 26 : 0));
  g.closePath();
  g.fillStyle = '#fffdf6';
  g.fill();

  g.fillStyle = INK;
  g.textAlign = 'center';
  g.font = '96px "Dela Gothic One", sans-serif';
  g.fillText('現打果汁', w / 2, 200);
  g.font = `28px ${MONO}`;
  g.fillText(time, w / 2, 252);

  const rule = (y: number) => {
    g.setLineDash([14, 10]);
    g.lineWidth = 3;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(right, y);
    g.stroke();
    g.setLineDash([]);
  };
  const line = (label: string, value: string, y: number, color = INK) => {
    g.fillStyle = color;
    g.font = `34px ${MONO}`;
    g.textAlign = 'left';
    g.fillText(label, left, y);
    g.font = `700 34px ${MONO}`;
    g.textAlign = 'right';
    g.fillText(value, right, y);
  };
  rule(282);
  rows.forEach((r, i) => {
    const y = top + i * row;
    if (r.kind === 'free') {
      g.fillStyle = INK;
      g.fillRect(left - 24, y - 38, right - left + 48, row);
    }
    line(r.label, `${r.hits} 下`, y, r.kind === 'free' ? '#fffdf6' : INK);
  });
  let y = top + rows.length * row;
  rule(y - 14);
  y += 38;
  line('合計', `${total} 下`, y);
  line('最長連打', String(best), y + row);
  line('打了幾杯', cups.length ? `${cups.length} 杯，最後一杯${cups.at(-1)}` : '0 杯', y + row * 2);
  line('規則改了', '0 行', y + row * 3);
  g.textAlign = 'center';
  g.font = `26px ${MONO}`;
  g.fillText('wemee.github.io/game/phaser-demo', w / 2, y + row * 4 + 16);
  return canvas;
}
