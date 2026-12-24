/**
 * 電波：歸零山登山地圖的一角。線是訊息走的路，人就站在線上；波從腳下經過，無線電就喊一聲。
 * 圈圈真的照那座山的地形算（coverage.ts），傳到山下時夠不夠大聲，決定字收得完不完整。
 */
import { drawBasemap } from '@/lib/rf/map/basemap';
import { coverage, type Coverage } from '@/lib/rf/map/coverage';
import { ICONS, type IconName } from '@/lib/rf/map/icons';
import { PLACES } from '@/lib/rf/map/places';
import { toX, toY, type View } from '@/lib/rf/map/view';
import { WORLD } from '@/lib/rf/map/terrain';
import { drawWaves, SIGNAL } from '@/lib/rf/map/waves';
import { createSpring } from '@/lib/kit/juice';
import { box, grow, layer, spot, trace, type Corner, type Moment, type Room } from './corner';

const FONT = "'Chocolate Classical Sans', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif";
/** 喊話的人站的山頭、收得到的地方。桌機往下看得到登山口，手機那一條只夠看到旁邊的山壁 */
export const FROM = PLACES.another;
export const TO = { wide: PLACES.trailhead, tall: PLACES.cliff };
/** 人站在線上哪裡（0～1） */
const STAND = { wide: 0.44, tall: 0.5 };
const WORDS = '我沒事';

/** 訊號越小，掉的字越多 */
export function heard(force: number): string {
  if (force >= 0.3) return WORDS;
  if (force >= 0.17) return '我…事';
  return force >= 0.08 ? '沙…沒…' : '';
}

/** 地圖怎麼擺，喊話的人才會剛好站在線上 */
export function look(room: Room): View {
  const { w, h, tall, mid } = room;
  // 手機窄的時候退遠一點，收訊的人才不會躲在招牌後面；桌機高的時候拉近，免得看到地圖外面
  const scale = tall ? Math.min(76, (mid - 144) / (FROM.x - TO.tall.x)) : Math.max(80 * grow(room), (h - mid) / (WORLD.height - 0.06 - FROM.y));
  const [x, y] = tall ? [mid, h * STAND.tall] : [w * STAND.wide, mid];
  return { width: w, height: h, scale, cx: FROM.x - (x - w / 2) / scale, cy: FROM.y - (y - h / 2) / scale };
}

const pictures = new Map<IconName, HTMLImageElement>();
/** 圖示是 SVG 字串，轉成圖片才畫得進 canvas；還沒好就先不畫 */
function picture(name: IconName): HTMLImageElement | null {
  let img = pictures.get(name);
  if (!img) {
    img = new Image();
    img.src = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 60" width="144" height="180">${ICONS[name]}</svg>`)}`;
    pictures.set(name, img);
  }
  return img.complete && img.width ? img : null;
}

export default function rf(): Corner {
  let back: ReturnType<typeof layer> | null = null;
  let view: View;
  let field: Coverage | null = null;
  /** 正在往外跑的圈：離發射多久、多大聲、到了沒 */
  let shouts: { age: number; force: number; there: boolean }[] = [];
  let words = '';
  let since = 99;
  const pop = createSpring({ hz: 4.2, damping: 0.42 });
  const hop = createSpring({ hz: 3.2, damping: 0.3 });
  const SPEED = 170;

  return {
    fit(room) {
      view = look(room);
      field ??= coverage(FROM, { reach: 4 });
      const board = room.tall ? { left: 0, top: 0, right: 116, bottom: room.h } : { left: 0, top: 0, right: 170, bottom: 88 };
      back = layer(room, (g) => {
        drawBasemap(g, view, { ratio: room.dpr, skip: ['another', 'trailhead', 'cliff'], panels: [board], hide: room.tall ? ['folds'] : [] });
      });
      picture('hiker');
      picture('keeper');
    },

    hit(force) {
      shouts.push({ age: 0, force, there: false });
      hop.kick(force * 60);
    },

    draw(m: Moment) {
      const { g, w, h, tall, dt } = m;
      g.drawImage(back!.canvas, 0, 0, w, h);
      const to = tall ? TO.tall : TO.wide;
      const [ox, oy] = [toX(view, FROM.x), toY(view, FROM.y)];
      const [tx, ty] = [toX(view, to.x), toY(view, to.y)];
      const far = Math.hypot(tx - ox, ty - oy);

      // 圈圈只有一截寬，像真的喊了一聲：外緣往外跑，內緣跟在後面
      shouts = shouts.filter((s) => (s.age += dt) * SPEED < 460);
      for (const s of shouts) {
        const front = s.age * SPEED;
        const tail = Math.max(0, front - 40 - s.force * 130);
        g.save();
        g.beginPath();
        g.arc(ox, oy, front, 0, Math.PI * 2);
        g.arc(ox, oy, tail, 0, Math.PI * 2, true);
        g.clip();
        drawWaves(g, view, field!, { time: m.time, gap: 11, thick: 3 + s.force * 8, alpha: Math.min(1, 0.45 + s.force) * Math.max(0, 1 - front / 460) });
        g.restore();
        if (!s.there && front >= far) {
          s.there = true;
          const got = heard(s.force);
          if (got) {
            words = got;
            since = 0;
            pop.value = 0.2;
            pop.target = 1;
          }
        }
      }

      // 線：訊息走的路，白邊墊底
      g.lineCap = g.lineJoin = 'round';
      for (const [color, width] of [['#fffaf0', 7], [SIGNAL, 3.2]] as const) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        trace(g, m);
        g.stroke();
      }

      // 收的人
      const keeper = picture('keeper');
      const glad = since < 0.7 && words === WORDS && !m.calm ? Math.abs(Math.sin(since * 13)) * 7 : 0;
      const size = tall ? 0.78 : 0.94 * grow(m);
      if (keeper) g.drawImage(keeper, tx - 24 * size, ty - 57 * size - glad, 48 * size, 60 * size);

      // 喊的人站在線上，跟著一起一伏
      const t = STAND[tall ? 'tall' : 'wide'];
      const foot = spot(m, t);
      const ahead = m.u(t + 0.05) - m.u(t - 0.05);
      hop.target = 0;
      if (!m.calm) hop.update(dt);
      const hiker = picture('hiker');
      if (hiker) {
        g.save();
        g.translate(foot.x, foot.y - Math.max(0, hop.value));
        // 手機的線是直的，人還是要正著站
        g.rotate(tall ? 0 : Math.max(-0.4, Math.min(0.4, -ahead * m.reach / (0.1 * w) * 0.5)));
        g.drawImage(hiker, -24 * size, -57 * size, 48 * size, 60 * size);
        g.restore();
      }

      // 收到的字
      since += dt;
      if (since > 3.4) pop.target = 0;
      if (m.calm) pop.value = pop.target;
      else pop.update(dt);
      if (pop.value > 0.03 && words) {
        const full = words === WORDS;
        g.font = `700 16px ${FONT}`;
        const wide = g.measureText(words).width + 24;
        const bx = Math.min(Math.max(tx - wide / 2, tall ? 130 : 8), w - wide - 8);
        const by = tall ? ty + 8 : ty + 12;
        g.save();
        g.translate(tx, by);
        g.scale(Math.max(pop.value, 0), Math.max(pop.value, 0));
        g.translate(-tx, -by);
        g.fillStyle = full ? '#22342d' : '#6a6f66';
        g.beginPath();
        g.moveTo(tx - 6, by + 1);
        g.lineTo(tx, by - 7);
        g.lineTo(tx + 6, by + 1);
        g.fill();
        box(g, bx, by, wide, 31, 14, full ? '#22342d' : '#6a6f66');
        g.fillStyle = '#fff';
        g.fillText(words, bx + 12, by + 21);
        g.restore();
      }
    },
  };
}
