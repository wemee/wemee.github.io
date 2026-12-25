/** 展品三：十二把真的 617 位大鎖，其中兩把抽到同一個質數。任兩把求最大公因數，撞到就一起開 */
import { ease, lerp, sound } from '@/lib/kit';
import { NIGHT, dot, text } from '../night';
import { BODY, HOOP, halo, hall, lock } from './draw';
import { WALL } from './keys';
import { $, grow, openRoom, type Rect, type Room } from '../room';
import { gcd, say } from './rsa';

const NAMES = WALL.map(String);
/** 一對比多久給人看，秒。真的算只要零點幾毫秒 */
const LOOK = 0.75, FLASH = 0.03;
const PAIRS = WALL.flatMap((_, i) => WALL.slice(i + 1).map((_, k) => [i, i + 1 + k] as const));

/** 輾轉相除：回傳最大公因數，和一路上餘數剩幾位 */
function divide(a: bigint, b: bigint) {
  const left: number[] = [];
  while (b) { [a, b] = [b, a % b]; left.push(b ? String(b).length : 0); }
  return { common: a, left };
}

export function wall(root: HTMLElement) {
  const status = $(root, '.status'), all = $<HTMLButtonElement>(root, '.main');
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.rack button')], foot = $(root, '.foot');
  let picked: number[] = [];
  /** 正在比的一對，t 0～1 */
  let match: { pair: readonly [number, number]; t: number; left: number[]; common: bigint } | null = null;
  let sweep = -1, sweepMs = 0, sweepHit = -1;
  let opened: readonly [number, number] | null = null;
  let open = 0, idle = 0, floor = 0;
  let cells: Rect[] = [];
  const up = WALL.map(() => 0);

  const tell = (s: string) => { status.textContent = s; };
  const face = () => buttons.forEach((b, i) => {
    b.setAttribute('aria-pressed', String(picked.includes(i)));
    b.setAttribute('aria-label', `${i + 1} 號鎖，617 位${opened?.includes(i) ? '，開了' : ''}`);
  });
  const hit = ([a, b]: readonly [number, number], said: string) => {
    opened = [a, b];
    open = 0;
    picked = [];
    sound.thud({ freq: 110 });
    sound.chord(['G4', 'C5', 'E5', 'G5'], { strum: 0.05 });
    tell(said);
    all.textContent = '再鎖回去';
    face();
  };
  const invite = () => tell('挑兩把來比。或是全部比一遍，一共 66 對。');
  const reset = () => { opened = null; open = 0; picked = []; match = null; sweep = -1; all.textContent = '全部比一遍'; invite(); face(); };

  function compare(a: number, b: number) {
    const { common, left } = divide(WALL[a]!, WALL[b]!);
    match = { pair: [a, b], t: 0, common, left };
    tell(`${a + 1} 號和 ${b + 1} 號，求最大公因數。`);
  }
  function settle() {
    const { pair, common } = match!, [a, b] = pair;
    match = null;
    if (common > 1n) return hit(pair, `除到最後剩下一個 ${String(common).length} 位的質數。${a + 1} 號和 ${b + 1} 號都用了它，一起開了。`);
    picked = [];
    sound.tone({ freq: 220, to: 150, type: 'triangle', release: 0.2 });
    tell(`除到最後剩 1，${a + 1} 號和 ${b + 1} 號沒有共用的質數。換一對。`);
    face();
  }

  buttons.forEach((b, i) => b.addEventListener('click', () => {
    if (!room.touched) { room.touched = true; match = null; picked = []; }
    if (match || sweep >= 0) return;
    if (opened) reset();
    picked = picked.includes(i) ? picked.filter((k) => k !== i) : [...picked, i];
    sound.click();
    face();
    if (picked.length === 2) compare(picked[0]!, picked[1]!);
    else if (picked.length) tell(`${i + 1} 號，617 位。這麼大的鎖，只要質數沒挑壞，還沒有人公開拆開過。再挑一把。`);
    else invite();
  }));
  all.addEventListener('click', () => {
    room.touched = true;
    if (opened) return reset();
    if (sweep >= 0) return;
    match = null;
    picked = [];
    face();
    const start = performance.now();
    sweepHit = PAIRS.findIndex(([a, b]) => gcd(WALL[a]!, WALL[b]!) > 1n);
    // 找到了也要把剩下的比完，時間才是 66 對的
    for (const [a, b] of PAIRS.slice(sweepHit + 1)) gcd(WALL[a]!, WALL[b]!);
    sweepMs = performance.now() - start;
    sweep = room.calm ? PAIRS.length : 0;
    tell('66 對，一對一對比。');
  });

  const room: Room = openRoom(root, {
    resize(room) { cells = buttons.map((b) => room.at(b)); floor = room.at(foot).y - 14; },
    update(dt) {
      if (match) {
        match.t = grow(match.t, dt, LOOK, room.calm);
        if (match.t < 1) sound.tone({ freq: 300 + match.t * 500, type: 'square', release: 0.03, gain: 0.03, id: 'gcd', gap: 60 });
        else settle();
      }
      if (sweep >= 0) {
        const before = Math.floor(sweep);
        sweep += dt / FLASH;
        if (Math.floor(sweep) !== before) sound.tone({ freq: 380 + (before % 11) * 22, type: 'square', release: 0.03, gain: 0.03, id: 'gcd', gap: 40 });
        if (sweep >= PAIRS.length) {
          sweep = -1;
          const [a, b] = PAIRS[sweepHit]!;
          hit([a, b], `66 對全部比完，電腦只算了 ${say(sweepMs)}。${a + 1} 號和 ${b + 1} 號抽到同一個質數，一起開了。`);
        }
      }
      if (opened) open = grow(open, dt, 0.28, room.calm);
      // 沒人碰就自己先比一對，讓人知道這裡可以挑兩把
      if (!room.touched && !room.calm && !match && !opened && sweep < 0) {
        idle += dt;
        if (idle > 1.2 && idle < 90) { idle = 100; picked = [0, 5]; face(); compare(0, 5); }
      }
      const now = sweep >= 0 ? PAIRS[Math.floor(sweep)]! : match?.pair;
      up.forEach((u, i) => { up[i] = u + ((picked.includes(i) || now?.includes(i) || opened?.includes(i) ? 1 : 0) - u) * Math.min(1, dt * 18); });
    },
    draw(room) {
      const { g, w, h } = room;
      hall(g, w, h, floor);
      const s = Math.min(cells[0]!.w * 0.8, (cells[0]!.h - 16) / (BODY + HOOP), 170);
      const spot = (i: number) => ({ x: cells[i]!.cx, y: cells[i]!.cy + (s * (BODY + HOOP)) / 2 });
      WALL.forEach((_, i) => {
        const { x, y } = spot(i), on = up[i]!;
        if (on > 0.02) {
          halo(g, x, y - s * 0.6, s * 1.15, on);
        }
        const pop = opened?.includes(i) ? ease.outBack(open) : 0;
        g.globalAlpha = opened && !opened.includes(i) ? 0.45 : 1;
        lock(g, x, y - on * 5, s * lerp(1, 1.05, on), { metal: pop ? 'brass' : 'steel', open: pop, digits: NAMES[i] });
        text(g, i + 1, x, y - s * (BODY + 0.13) - on * 5, s * 0.17, pop ? NIGHT.yellow : NIGHT.cream);
        g.globalAlpha = 1;
      });
      const pair = sweep >= 0 ? PAIRS[Math.floor(sweep)] : match?.pair ?? opened;
      if (!pair) return;
      const a = spot(pair[0]), b = spot(pair[1]), y = s * 0.24;
      g.strokeStyle = NIGHT.yellow;
      g.lineWidth = 3;
      g.setLineDash(opened ? [] : [6, 6]);
      g.beginPath();
      g.moveTo(a.x, a.y - y);
      g.lineTo(b.x, b.y - y);
      g.stroke();
      g.setLineDash([]);
      dot(g, a.x, a.y - y, 5, NIGHT.yellow);
      dot(g, b.x, b.y - y, 5, NIGHT.yellow);
      const said = match ? `剩 ${match.left[Math.min(match.left.length - 1, Math.floor(match.t * match.left.length))]} 位` : opened ? '同一個質數' : '';
      if (!said) return;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - y;
      g.font = '18px Huninn, sans-serif';
      const wide = g.measureText(said).width + 24;
      g.fillStyle = NIGHT.yellow;
      g.fillRect(mx - wide / 2, my - 17, wide, 34);
      text(g, said, mx, my + 1, 18, NIGHT.ink);
    },
  });
  reset();
  room.loop.start();
  return { room, debug: { compare, get opened() { return opened; }, reset } };
}
