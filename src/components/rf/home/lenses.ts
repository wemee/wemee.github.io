/**
 * 無線電轉到某個頻道時，整張地圖換成那一課的看法。
 * 每個看法都是現算的：距離圈是自由空間損耗、波束是六根天線的陣列因子、接力用真的鏈路。
 */
import { halo, INK, MAP_FONT } from '@/lib/rf/map/basemap';
import { coverage, type Coverage } from '@/lib/rf/map/coverage';
import type { RfMap } from '@/lib/rf/map/map';
import { PLACES, type PlaceId } from '@/lib/rf/map/places';
import { bearingDeg, distanceKm, LORA_MHZ, sight } from '@/lib/rf/map/sight';
import type { LessonSlug } from '@/lib/rf/map/story';
import type { Spot } from '@/lib/rf/map/terrain';
import { toX, toY, type View } from '@/lib/rf/map/view';
import { drawWaves, SIGNAL } from '@/lib/rf/map/waves';
import { fsplDb } from '@/lib/rf/radio';

export interface Lens {
  waves?(ctx: CanvasRenderingContext2D, view: View, time: number): void;
  draw?(ctx: CanvasRenderingContext2D, view: View, time: number): void;
  leave?(): void;
}

interface Stage {
  map: RfMap;
  /** 從稜線發射的覆蓋，反正首頁本來就算好了 */
  ridge: Coverage;
  /** 使用者關掉動態效果：直接看結局那一格 */
  still: boolean;
  /** 接力走到最後一棒 */
  onArrive(): void;
}

const DEEP = '#a63a08';
const EDGE = 'rgba(255, 250, 240, 0.94)';
const at = (v: View, p: Spot): [number, number] => [toX(v, p.x), toY(v, p.y)];

function note(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: CanvasTextAlign = 'center', color = DEEP, size = 16) {
  ctx.font = `${size}px ${MAP_FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  halo(ctx, text, x, y, color, EDGE, 5);
}

/** n 根天線排一排、間隔半波長，正對 0 度時各方向的增益 dB。後面有反射板，所以背面少 18 dB */
export function arrayGainDb(offAxis: number, n = 6): number {
  const psi = (Math.PI * Math.sin((offAxis * Math.PI) / 180)) / 2;
  const factor = Math.abs(psi) < 1e-6 ? 1 : Math.abs(Math.sin(n * psi) / (n * Math.sin(psi)));
  const behind = Math.cos((offAxis * Math.PI) / 180) < 0 ? 18 : 0;
  return Math.max(-34, 10 * Math.log10(n) + 20 * Math.log10(factor + 1e-6) - behind);
}

/** 電快沒了：發射功率降到百分之一 */
const SAVE_DB = 20;

/** 訊息接力的四棒。Meshtastic 預設最多轉送三次，剛好 */
export const RELAY: PlaceId[] = ['you', 'hut', 'cliff', 'forest', 'trailhead'];

const lenses: Record<LessonSlug, (stage: Stage) => Lens> = {
  /* 沒有山的世界：每遠一倍多花 6 dB */
  'link-budget': ({ ridge }) => {
    const { step, rings, rays } = ridge;
    const flat: Coverage = { ...ridge, margin: new Float32Array(rays * rings) };
    // 47 dB 是 6.4 公里外的餘裕；線粗要拉開才看得出遠近，所以從 1 公里的損耗開始扣
    for (let a = 0; a < rays; a++) for (let r = 0; r < rings; r++) flat.margin[a * rings + r] = 58 - 2.1 * Math.max(0, fsplDb((r + 1) * step, LORA_MHZ) - fsplDb(0.5, LORA_MHZ));
    return {
      waves: (ctx, v, time) => drawWaves(ctx, v, flat, { time, thick: 6 }),
      draw(ctx, v) {
        const [x, y] = at(v, PLACES.you);
        const turn = Math.atan2(PLACES.trailhead.y - PLACES.you.y, PLACES.trailhead.x - PLACES.you.x) + 0.12;
        for (const km of [0.5, 1, 2, 4]) {
          const r = km * v.scale;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.4;
          ctx.stroke();
          if (km < 1) continue;
          note(ctx, `${km} 公里 −${fsplDb(km, LORA_MHZ).toFixed(0)} dB`, x + Math.cos(turn) * r, y + Math.sin(turn) * r, 'center', INK);
        }
      },
    };
  },

  /* 電波不是一條線，是一顆橄欖球 */
  fresnel: () => {
    const paths = [sight(PLACES.you, PLACES.trailhead), sight(PLACES.you, PLACES.hut)];
    /** 真正的寬度在這張圖上只有兩三個像素 */
    const fat = 14;
    return {
      waves(ctx, v, time) {
        for (const path of paths) {
          const { profile } = path;
          const a = profile[0];
          const b = profile[profile.length - 1];
          const [ux, uy] = [(b.x - a.x) / path.distanceKm, (b.y - a.y) / path.distanceKm];
          for (const part of [1, 0.66, 0.33]) {
            ctx.beginPath();
            const side = (s: number, list: typeof profile) => {
              for (const p of list) {
                const w = (p.fresnel / 1000) * fat * part * s;
                ctx.lineTo(toX(v, p.x - uy * w), toY(v, p.y + ux * w));
              }
            };
            side(1, profile);
            side(-1, [...profile].reverse());
            ctx.closePath();
            ctx.fillStyle = `rgba(232, 89, 12, ${0.2 + 0.05 * Math.sin(time * 5 - part * 6)})`;
            ctx.fill();
          }
          const wall = path.blocks[0];
          ctx.strokeStyle = SIGNAL;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(...at(v, a));
          ctx.lineTo(...at(v, wall ?? b));
          ctx.stroke();
        }
      },
      draw(ctx, v) {
        const [through] = paths;
        // 被山切掉的那幾段打叉線
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        through.profile.forEach((p, i) => {
          if (p.ground < p.sight || i % 5) return;
          const [x, y] = at(v, p);
          const w = (p.fresnel / 1000) * fat * v.scale * 0.8 + 3;
          ctx.moveTo(x - w * 0.7, y - w * 0.4);
          ctx.lineTo(x + w * 0.7, y + w * 0.4);
        });
        ctx.stroke();
        const wall = through.blocks.reduce((m, b) => (b.over > m.over ? b : m));
        const [x, y] = at(v, wall);
        note(ctx, `這裡高出 ${Math.round(wall.over)} 公尺`, x - 34, y + 20, 'right', INK);
        const [hx, hy] = at(v, PLACES.hut);
        note(ctx, '看得到山屋', hx - 24, hy - 30, 'right');
        note(ctx, `（橄欖球畫胖了 ${fat} 倍）`, x - 34, y + 42, 'right', INK, 13);
      },
    };
  },

  /* 波束在山谷裡找山屋 */
  antenna: ({ ridge, still }) => {
    const beam: Coverage = { ...ridge, margin: new Float32Array(ridge.margin) };
    const home = bearingDeg(PLACES.you, PLACES.hut);
    let start = -1;
    let aim = 0;
    return {
      waves(ctx, v, time) {
        if (start < 0) start = time;
        // 掃過頭、掃回來、鎖住；每八秒重來一次
        const t = still ? 7 : (time - start) % 8;
        aim = home + 62 * Math.exp(-t * 0.8) * Math.cos(t * 2.6);
        for (let a = 0; a < beam.rays; a++) {
          const gain = arrayGainDb((a / beam.rays) * 360 - aim);
          for (let r = 0; r < beam.rings; r++) beam.margin[a * beam.rings + r] = ridge.margin[a * beam.rings + r] - SAVE_DB + gain;
        }
        drawWaves(ctx, v, beam, { time, thick: 15 });
      },
      draw(ctx, v) {
        const on = Math.abs(aim - home) < 5;
        const [x, y] = at(v, PLACES.hut);
        note(ctx, on ? '聽到了' : '……', x + 26, y - 8, 'left', on ? DEEP : INK, 18);
      },
    };
  },

  /* 放大鏡：回音壁旁邊 1.6 公尺，直接來的和彈回來的疊在一起 */
  multipath: () => {
    const lambda = 0.325;
    const n = 26;
    const wide = 1.6;
    /** 四條路：直達、兩面岩壁、地面。方向（弧度）與大小 */
    const rays = [[1.5, 1], [-1.2, 0.72], [-0.2, 0.5], [2.7, 0.42]];
    return {
      waves(ctx, v, time) {
        const [cx, cy] = at(v, PLACES.cliff);
        const [hx, hy] = at(v, PLACES.hut);
        ctx.strokeStyle = SIGNAL;
        ctx.lineWidth = 3;
        ctx.setLineDash([9, 7]);
        ctx.lineDashOffset = -time * 40;
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(cx, cy);
        ctx.moveTo(hx, hy);
        ctx.lineTo(cx - 0.62 * v.scale, cy - 0.5 * v.scale);
        ctx.lineTo(cx, cy);
        ctx.moveTo(hx, hy);
        ctx.lineTo(cx + 0.5 * v.scale, cy - 0.66 * v.scale);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        ctx.setLineDash([]);
      },
      draw(ctx, v, time) {
        const [px, py] = at(v, PLACES.cliff);
        const R = Math.min(118, v.width * 0.2);
        const x = Math.min(v.width - R - 16, px + R + 26);
        const y = Math.min(v.height - R - 20, py + 10);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x - R * 0.7, y - R * 0.7);
        ctx.moveTo(px, py);
        ctx.lineTo(x - R * 0.72, y + R * 0.68);
        ctx.stroke();
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fillStyle = '#fffaf0';
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.fillStyle = SIGNAL;
        for (let j = 0; j <= n; j++) {
          for (let i = 0; i <= n; i++) {
            const mx = (i / n - 0.5) * wide + (j % 2 ? wide / n / 2 : 0);
            const my = (j / n - 0.5) * wide;
            let re = 0;
            let im = 0;
            rays.forEach(([a, g], k) => {
              const phase = ((2 * Math.PI) / lambda) * (mx * Math.cos(a) + my * Math.sin(a)) + (k > 1 ? Math.sin(time * 0.5 + k) * 0.9 : 0);
              re += g * Math.cos(phase);
              im += g * Math.sin(phase);
            });
            const s = Math.min(1, Math.hypot(re, im) / 2.1);
            ctx.beginPath();
            ctx.arc(x + (mx / wide) * R * 2, y + (my / wide) * R * 2, (s * R * 1.12) / n, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // 一雙登山鞋當比例尺：28 公分
        const foot = (0.28 / wide) * R * 2;
        const step = (Math.sin(time * 1.2) > 0 ? 0.16 : 0) * R;
        for (const s of [-1, 1]) {
          ctx.save();
          ctx.translate(x + s * foot * 0.3 - R * 0.1 + step, y + R * 0.06);
          ctx.rotate(s * 0.12);
          ctx.fillStyle = INK;
          ctx.beginPath();
          ctx.ellipse(0, -foot * 0.16, foot * 0.2, foot * 0.3, 0, 0, Math.PI * 2);
          ctx.ellipse(0, foot * 0.34, foot * 0.15, foot * 0.17, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.stroke();
        note(ctx, '這個圓只有 1.6 公尺寬', x, y - R - 16, 'center', INK);
      },
    };
  },

  /* 沙沙聲蓋過去；講慢十倍，多撈回 10 dB */
  shannon: ({ still }) => {
    const slow = coverage(PLACES.forest);
    // LongFast 是 SF11，換成 SF7 快十倍，解調門檻高 10 dB
    const fast: Coverage = { ...slow, margin: slow.margin.map((m) => m - 10) };
    const dots = Array.from({ length: 3600 }, (_, i) => ({ x: (i * 0.7548776662) % 1, y: (i * 0.5698402909) % 1, p: (i * 0.618) % 1 }));
    let now = slow;
    return {
      waves(ctx, v, time) {
        const turn = still ? 0.9 : (time % 7) / 7;
        now = turn < 0.45 ? fast : slow;
        const t = turn < 0.45 ? turn / 0.45 : (turn - 0.45) / 0.55;
        drawWaves(ctx, v, now, { time: now === fast ? time * 2.4 : time * 0.7, reach: t * 5.5, gap: now === fast ? 7 : 15, thick: now === fast ? 3.4 : 9 });
      },
      draw(ctx, v, time) {
        const beat = Math.floor(time * 12);
        ctx.fillStyle = 'rgba(34, 41, 42, 0.62)';
        for (const d of dots) {
          const k = (d.p * 97 + beat * 0.379) % 1;
          if (k < 0.4) continue;
          ctx.fillRect(((d.x + beat * 0.137) % 1) * v.width, ((d.y + beat * 0.211) % 1) * v.height, 1 + k * 1.8, 1 + k * 1.8);
        }
        const [x, y] = at(v, PLACES.forest);
        note(ctx, now === fast ? '講很快，到不了' : '講慢十倍，到了', x, y - 32, 'center', now === fast ? INK : DEEP, 18);
      },
    };
  },

  /* 一站傳一站 */
  mesh: ({ map, still, onArrive }) => {
    const nodes = RELAY.slice(1, 4).map((id) => map.marker({ at: PLACES[id], icon: 'node', label: `${PLACES[id].name}的節點`, size: 46 }));
    const hop = 1.25;
    const fields: Coverage[] = [];
    let start = -1;
    let told = -1;
    let leg = -1;
    return {
      waves(ctx, v, time) {
        if (start < 0) start = time;
        const round = hop * 4 + 2.4;
        const t = still ? hop * 4 : time - start;
        const run = Math.floor(t / round);
        const lap = t - run * round;
        leg = Math.min(4, Math.floor(lap / hop));
        nodes.forEach((n, i) => {
          n.el.classList.toggle('is-lit', leg > i);
          n.el.classList.toggle('is-on', leg === i + 1);
        });
        if (leg > 3) {
          if (told !== run) {
            told = run;
            onArrive();
          }
          return;
        }
        const from = PLACES[RELAY[leg]];
        fields[leg] ??= coverage(from, { rays: 240, step: 0.1, reach: 4 });
        const gone = lap / hop - leg;
        ctx.save();
        ctx.globalAlpha = 1 - gone * 0.55;
        drawWaves(ctx, v, fields[leg], { time, reach: gone * distanceKm(from, PLACES[RELAY[leg + 1]]) * 1.25 + 0.05, thick: 7.4 });
        ctx.restore();
      },
      draw(ctx, v) {
        ctx.lineCap = 'round';
        for (let i = 0; i < Math.min(4, leg); i++) {
          ctx.beginPath();
          ctx.moveTo(...at(v, PLACES[RELAY[i]]));
          ctx.lineTo(...at(v, PLACES[RELAY[i + 1]]));
          ctx.strokeStyle = EDGE;
          ctx.lineWidth = 8;
          ctx.stroke();
          ctx.strokeStyle = SIGNAL;
          ctx.lineWidth = 4;
          ctx.stroke();
        }
      },
      leave: () => nodes.forEach((n) => n.remove()),
    };
  },
};

export const openLens = (slug: LessonSlug, stage: Stage): Lens => lenses[slug](stage);
