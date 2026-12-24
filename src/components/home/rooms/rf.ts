/** 一張登山地圖，山裡散著幾個人。點哪裡，那裡就有人喊一聲；被山擋住的聽不到，頭上一個叉 */
import { sound } from '@/lib/kit/sound';
import { clamp, ease } from '@/lib/kit/juice';
import { audible } from '@/lib/home/hush';
import { Holler, PEOPLE } from '@/lib/home/holler';
import { createAir } from '@/lib/rf/map/air';
import { drawBasemap, INK, MAP_FONT } from '@/lib/rf/map/basemap';
import { contours } from '@/lib/rf/map/contour';
import { ICONS } from '@/lib/rf/map/icons';
import { bodyBox, keepOnPaper, toSpot, toX, toY, type View } from '@/lib/rf/map/view';
import { drawWaves } from '@/lib/rf/map/waves';
import { onTap, paper, type Room } from '../room';

const rest = () => new Promise((go) => setTimeout(go));
const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });

/** 圖示是 SVG 字串，轉成圖片才畫得進 canvas */
const picture = async (body: string) => {
  const img = new Image();
  img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 60" width="144" height="180">${body}</svg>`)}`;
  await img.decode();
  return img;
};
/** 還沒收到的人：無線電上沒有電波、背包灰灰的，一收到就亮起來 */
const QUIET = ICONS.hiker.replace(/<g class="on".*?<\/g>/s, '').replace('#ffc61a', '#9db8bd');

export async function mount(box: HTMLElement): Promise<Room> {
  // 第一次畫這張地圖要算整座山的等高線和陰影，拆開來做，捲到這裡才不會頓一下
  contours(50);
  await rest();
  drawBasemap(make(8, 8).getContext('2d')!, { width: 8, height: 8, cx: 7, cy: 4, scale: 1 });
  await rest();
  const [loud, quiet] = await Promise.all([picture(ICONS.hiker), picture(QUIET), document.fonts.load(`16px ${MAP_FONT}`, '山').catch(() => 0)]);

  const map = new Holler();
  const air = createAir();
  let time = 0;
  let view: View;
  let size = 1;
  let back: HTMLCanvasElement;
  /** 這間看不看得到整個人，切掉一半的不畫 */
  const whole = (p: { x: number; y: number }) => Math.abs(toX(view, p.x) - view.width / 2) < view.width / 2 - 14 * size && toY(view, p.y) < view.height;

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight];
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const scale = Math.max(Math.min(w / 6.9, h / 6), w / 12.4);
      view = keepOnPaper({ width: w, height: h, scale, cx: 7, cy: 4.15 });
      size = clamp(scale / 78, 0.66, 1.1);
      back = make(w * ratio, h * ratio);
      const g = back.getContext('2d')!;
      g.scale(ratio, ratio);
      const crowd = PEOPLE.filter(whole).map((p) => bodyBox(toX(view, p.x), toY(view, p.y), 56 * size, 18 * size));
      drawBasemap(g, view, { ratio, hide: ['folds'], panels: crowd, crowd });
    },
    update(dt) {
      time += dt;
      const { from } = map;
      for (const q of map.step(dt)) {
        if (!audible() || !whole(q)) continue;
        if (q.hears) sound.tone({ freq: 520 + 50 * q.x, type: 'triangle', release: 0.12, gain: 0.1 });
        else sound.tone({ freq: 190, to: 140, type: 'triangle', release: 0.16, gain: 0.1 });
      }
      if (map.from !== from) hey();
    },
    render(g) {
      const { width: w, height: h } = sheet;
      g.drawImage(back, 0, 0, w, h);
      drawWaves(g, view, map.field, { time, reach: map.front, gap: 13, alpha: 0.85 * map.alpha });
      const all = [...map.listeners.filter(whole), { ...map.from, hears: true, since: map.age, me: true }].sort((a, b) => a.y - b.y);
      for (const q of all) person(g, q, 'me' in q);
    },
  });

  function person(g: CanvasRenderingContext2D, q: { x: number; y: number; hears: boolean; since: number }, me: boolean) {
    const [x, y] = [toX(view, q.x), toY(view, q.y)];
    const reached = q.since >= 0;
    // 聽到的跳兩下，喊的人用力蹬一下
    const hop = reached && q.hears && q.since < 0.7 ? Math.abs(Math.sin((q.since / 0.35) * Math.PI)) * (me ? 13 : 9) * size : 0;
    const s = size * (me ? 1.15 : 1);
    g.drawImage(me || (reached && q.hears) ? loud : quiet, x - 24 * s, y - 57 * s - hop, 48 * s, 60 * s);
    if (me) return shout(g, x + 13 * s, y - 60 * s, q.since);
    if (!reached || q.hears) return;
    const pop = ease.outBack(clamp(q.since / 0.22, 0, 1));
    const r = 8.5 * size * pop;
    g.save();
    g.translate(x, y - 66 * size);
    g.lineCap = 'round';
    for (const [color, width] of [['#fffaf0', 9], ['#e2321f', 5]] as const) {
      g.strokeStyle = color;
      g.lineWidth = width * size;
      g.beginPath();
      g.moveTo(-r, -r);
      g.lineTo(r, r);
      g.moveTo(r, -r);
      g.lineTo(-r, r);
      g.stroke();
    }
    g.restore();
  }

  /** 喊的那一聲。站在最右邊的人往左邊喊，字才不會出去 */
  function shout(g: CanvasRenderingContext2D, x: number, y: number, since: number) {
    if (since > 1.5) return;
    const s = 24 * Math.max(0.85, size);
    const right = x + s * 2.2 < view.width;
    g.save();
    g.translate(right ? x : x - s * 1.1, Math.max(y, s * 0.75));
    g.rotate(right ? -0.12 : 0.12);
    const k = ease.outBack(clamp(since / 0.2, 0, 1)) * (since > 1.3 ? (1.5 - since) / 0.2 : 1);
    g.scale(k, k);
    g.font = `900 ${s}px 'Home Black', 'PingFang TC', sans-serif`;
    g.textAlign = right ? 'left' : 'right';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = '#fffaf0';
    g.lineWidth = 6;
    g.strokeText('喂！', 0, 0);
    g.fillStyle = INK;
    g.fillText('喂！', 0, 0);
    g.restore();
  }

  const hey = () => audible() && air.speak('wei4', { pitch: 150, gain: 0.35 });
  onTap(box, (p) => {
    // 站得下整個人的地方才站
    const x = clamp(p.x, 20 * size, view.width - 20 * size);
    const y = clamp(p.y + 10, 66 * size, view.height - 8);
    map.shout(toSpot(view, x, y));
    hey();
  });
  return { destroy: () => sheet.loop.destroy() };
}
