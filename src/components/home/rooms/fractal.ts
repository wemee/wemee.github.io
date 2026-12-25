/** 房間裡站著整棟公寓，其中一間就是這一間。沒人碰就慢慢往裡掉，點一下猛地掉一層，永遠掉不完 */
import { lerp, reducedMotion } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { buildHouse, Fall, levels, ME, type House } from '@/lib/home/droste';
import { Bake, drawFall, type Art, type Sign } from '@/lib/home/droste.draw';
import { audible } from '@/lib/home/hush';
import { paintShaft } from '@/lib/home/shaft';
import { onTap, paper, type Room } from '../room';
import { ROOMS } from '../rooms';

const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
/** 圖太慢就不等了，先用門牌的顏色頂著（毫秒） */
const PATIENCE = 2500;

export function mount(box: HTMLElement): Room {
  // 名字、字體、圖都從頁面上的門牌拿，裡面那棟才會和外面一模一樣
  const views = new Map(ROOMS.map(({ id }) => [id, document.querySelector<HTMLElement>(`[data-room="${id}"]`)]));
  const signs = new Map<string, Sign>();
  const pictures = new Map<string, HTMLImageElement | HTMLCanvasElement>();
  let waiting = 0;
  let stale = false;
  for (const [id, view] of views) {
    const [h3, p] = ['h3', 'p'].map((tag) => view?.closest('.room')?.querySelector(tag));
    if (!view || !h3 || !p) continue;
    const { fontFamily, fontWeight } = getComputedStyle(h3);
    signs.set(id, { title: h3.textContent ?? '', hint: p.textContent ?? '', face: `${fontWeight} __ ${fontFamily}` });
    if (id === ME) continue;
    const poster = new Image();
    waiting++;
    poster.onload = poster.onerror = () => {
      waiting--;
      if (poster.naturalWidth && !pictures.has(id)) pictures.set(id, poster);
      stale = true;
    };
    poster.src = view.querySelector('img')?.src ?? '';
  }

  /** 隔壁正在演的那幾間直接拿它的畫布，裡面那棟就跟著一起動。WebGL 的拿不到，用海報 */
  const live = (id: string) => {
    const view = views.get(id);
    // 自己不能算進去，不然會變成攝影機照螢幕；樓梯間另外畫一整條
    if (!view || id === ME || id === 'stairs' || view.dataset.live === undefined) return null;
    const canvas = view.querySelector('canvas');
    return canvas?.width && canvas.getContext('2d') ? canvas : null;
  };
  const title = document.getElementById('rooms-title')!;
  const art: Art = {
    picture: (id) => live(id) ?? pictures.get(id) ?? null,
    sign: (id) => signs.get(id),
    heading: title.textContent ?? '',
    family: getComputedStyle(title).fontFamily,
  };

  // 圖還沒到齊之前墊著海報，和第一格是同一張
  const own = views.get(ME)?.querySelector('img');
  if (own) box.style.background = `url("${own.src}") center / cover`;
  const still = reducedMotion();
  const fall = new Fall(still);
  let before = 0;
  let house: House;
  let baked: Bake;
  let waited = 0;
  let beat = 0;
  let shown = false;
  let shaft: ReturnType<typeof paintShaft> | null = paintShaft(make);

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      house = buildHouse(ROOMS, box.clientWidth / box.clientHeight);
      baked = new Bake(house, art, make);
    },
    update(dt) {
      waited += dt * 1000;
      shown ||= waiting === 0 || waited > PATIENCE;
      if (!shown) return;
      // 整棟先站好讓人看清楚，看到大半間了才開始掉
      const { top, height } = box.getBoundingClientRect();
      if (top + height * 0.6 < innerHeight) fall.wake();
      const { value, done } = shaft?.next() ?? {};
      if (done && value) {
        pictures.set('stairs', value);
        shaft = null;
        stale = true;
      }
      before = fall.at;
      fall.step(dt);
    },
    render(g, alpha) {
      sheet.canvas.style.visibility = shown ? '' : 'hidden';
      if (!shown) return;
      const { width, height } = sheet;
      if (stale) baked.redraw();
      else if (++beat % 2) baked.redraw(ROOMS.map((r) => r.id).filter(live));
      stale = false;
      drawFall(g, house, art, baked, levels(house, lerp(before, fall.at, alpha), width, height), width, height, sheet.canvas.width / width);
    },
  });
  // 門牌的字晚一點才到，到了重烤
  const inked = () => { stale = true; };
  document.fonts.addEventListener('loadingdone', inked);

  const boom = () => { if (audible()) sound.thud({ freq: 74, gain: 0.36, release: 0.34, id: 'fall', gap: 180 }); };
  const drop = () => {
    shown = true;
    fall.drop();
    boom();
  };
  onTap(box, drop);
  // 減少動態的人是點了這一間才開門的，那一下就算數
  if (still) {
    fall.drop();
    boom();
  }
  return {
    destroy() {
      sheet.loop.destroy();
      document.fonts.removeEventListener('loadingdone', inked);
    },
  };
}
