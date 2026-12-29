/** 第二幕：切。刀子放哪裡就是押哪裡；切完往前翻、再滾，兩個方向都不扭才算乖。扭不扭全部照切出來的長度重算 */
import { sound } from '@/lib/kit';
import { at, AXIS, box, caught, flatten, handTilt, middle, reach, SIZE, slerp, toss, twists, type Track, type Vec } from './core';
import { $, bill, FLAT, REST, sfx, type Act, type Flick, type Shop } from './shop';

const WHOLE = SIZE[1];
/** 再短下去，手歪得多的時候整塊會繞著斜軸甩，看起來像扭、其實不是同一件事 */
const [SHORT, LONG] = [3.4, 14.2];
/** 一次翻三圈，才看得出差一點點的時候撐多久 */
const TURNS = { flip: 3.1, roll: 3 };
const LAP = 0.62;
/** 尺一排多高（px） */
const ROW = 36;
type Phase = 'knife' | 'chop' | 'ready' | 'air' | 'land' | 'show' | 'won';
type Way = 'flip' | 'roll';

export function cutAct(shop: Shop, serve: () => void) {
  const { scene } = shop;
  const ruler = $('.ruler');
  const lap = $('.lap');
  const tags = $('.tags');
  let phase: Phase = 'knife';
  let length = 10.8;
  /** 下刀之前有多長：整條，或剛剛那塊乖的 */
  let whole = WHOLE;
  /** 第一刀就切到乖的人：先記下來，再請他多切一刀看看 */
  let good: number | null = null;
  let grabbed = 0;
  let clock = 0;
  let blade = 0;
  let track: Track = { q: [FLAT], time: 1 };
  let twist = Infinity;
  let way: Way = 'flip';
  let passed: Record<Way, boolean> = { flip: false, roll: false };
  let high = 22;
  let fallen: { cm: number; way: Way }[] = [];

  const size = (): Vec => [SIZE[0], length, SIZE[2]];
  const height = (k: number) => REST + 4 * high * k * (1 - k);
  const knifeAt = () => length - whole / 2;

  // 三條尺照長短排，切過頭「長」就會掉到中間那一排。正在繞著轉的那條會亮，扭了就變紅
  ruler.innerHTML = [1, 0, 2].map((side) => `<div class="side" data-side="${side}"><b>${'寬長厚'[side]}</b><span class="track"><span class="bar"></span><span class="marks"></span></span><em></em></div>`).join('');
  const rows = [...ruler.children] as HTMLElement[];
  function draw() {
    const now = size();
    const mid = middle(now);
    const known = phase === 'won' || new Set(fallen.map((f) => f.way)).size > 1;
    const flying = phase === 'air' || phase === 'land';
    const bad = twist < Infinity && (phase === 'show' || (flying && clock >= twist) || phase === 'land');
    for (const row of rows) {
      const side = Number(row.dataset.side);
      const rank = now.filter((v, i) => v > now[side] || (v === now[side] && i > side)).length;
      const turning = side === AXIS[way] && (flying || (bad && phase === 'show'));
      row.style.translate = `0 ${rank * ROW}px`;
      row.classList.toggle('turn', turning && !bad);
      row.classList.toggle('mid', turning ? bad : known && !flying && mid === side);
      row.querySelector<HTMLElement>('.bar')!.style.width = `${(now[side] / WHOLE) * 100}%`;
      row.querySelector('.bar')!.textContent = row.classList.contains('mid') ? '中間' : turning ? '繞這邊' : '';
      row.querySelector('em')!.textContent = now[side].toFixed(1);
    }
    // 兩邊一樣長，中間那一格就不見了
    ruler.classList.toggle('even', mid === null);
    const put = (cm: number, name: string) => `<i class="${name}" style="left:${(cm / WHOLE) * 100}%"></i>`;
    rows[0].querySelector('.marks')!.innerHTML = fallen.map((f) => put(f.cm, 'no')).join('') + (good ? put(good, 'yes') : '');
    ruler.setAttribute('aria-label', `長 ${length.toFixed(1)}、寬 ${SIZE[0].toFixed(1)}、厚 ${SIZE[2].toFixed(1)} 公分`);
  }
  const note = (text: string) => { $('.cutnote').textContent = text; };
  const ate = () => note(bill.eaten ? `客人偷吃了 ${bill.eaten.toFixed(1)} 公分` : '');

  function hold(from: number) {
    phase = 'knife';
    whole = from;
    twist = Infinity;
    passed = { flip: false, roll: false };
    lap.hidden = true;
    tags.innerHTML = '';
    shop.offer(null);
    shop.hush();
    shop.pose = FLAT;
    shop.y = 0;
    shop.z = REST;
    shop.lift = 0;
    scene.show(true);
    scene.trim(from);
    scene.flag(false);
    scene.look('table');
    blade = 1.7;
    scene.knife(knifeAt(), blade);
    ate();
    draw();
  }
  /** 換一份新的，刀子停在上次的地方 */
  function fresh(ask = true) {
    good = null;
    hold(WHOLE);
    if (ask) { shop.tell(fallen.length ? '換個地方切' : '切短一點，再甩'); shop.hint('drag'); }
  }
  /** 剛剛那塊再切一刀 */
  function more() {
    good = length;
    length = good - 2;
    hold(good);
    shop.tell('隨你切');
    shop.hint('drag');
  }
  function chop() {
    phase = 'chop';
    clock = 0;
    shop.hint(null);
    shop.tell('');
    bill.cuts++;
  }
  function chopped() {
    sfx.chop();
    scene.trim(length);
    shop.y = (length - whole) / 2;
    const left = whole - length;
    scene.chop(length, () => { sfx.bite(); bill.eaten += left; if (phase !== 'knife') ate(); }, whole);
  }
  const ask = () => {
    // 多切那一刀只看滾的：往前翻一定乖，不用再看三圈
    const only: Way | null = passed.flip || (good && !passed.roll) ? 'roll' : passed.roll ? 'flip' : null;
    shop.tell(only === 'roll' ? (good ? '滾滾看' : '往前翻，乖\n那滾的呢？') : only ? '滾的，乖\n那往前翻呢？' : '往上甩');
    shop.hint(only ?? 'flip');
  };
  function fly(f: Flick) {
    way = f.way;
    high = 20 + f.power * 6;
    const full = toss(way, handTilt(f.slant) * (f.slant < 0 ? -1 : 1), 4.2 * f.sign, 4.2 * LAP, box(size()));
    track = caught(way, full, TURNS[way] * LAP);
    twist = twists(way, track)[0] ?? Infinity;
    phase = 'air';
    clock = 0;
    shop.hint(null);
    shop.tell('');
    scene.look('watch');
    if (way === 'flip') bill.flips++; else bill.others++;
    sfx.whoosh();
    draw();
  }
  function judge() {
    phase = 'show';
    lap.hidden = true;
    scene.look('table');
    const laps = Math.ceil(twist / LAP);
    if (twist < Infinity) {
      const moved = way === 'roll' || fallen.some((f) => f.way === 'roll');
      fallen.push({ cm: length, way });
      sound.pluck('A2', { gain: 0.3 });
      if (moved) shop.tell(way === 'roll' ? '切過頭了\n換成滾的會扭' : '太長了\n往前翻會扭', true);
      else shop.tell(laps > 2 ? `撐到第 ${laps} 圈才扭\n差一點` : laps > 1 && fallen.length > 1 ? '撐久一點了\n還是會扭' : '還是扭了', true);
      if (way === 'roll') tags.innerHTML = '<span class="bad">旗子轉到這頭了</span>';
      if (good) return won('端正方形那塊');
      draw();
      shop.later(way === 'roll' ? 3 : moved ? 2.6 : 1.7, fresh);
      return;
    }
    passed[way] = true;
    if (passed.flip && passed.roll) {
      shop.tell('怎麼甩都乖', true);
      sfx.yes();
      if (fallen.some((f) => f.way === 'roll')) { good = length; return won('上菜'); }
      // 還沒看過切過頭的樣子
      draw();
      shop.offer('再切短，會更乖嗎？', more);
      return;
    }
    sfx.ok();
    phase = 'ready';
    draw();
    ask();
  }
  function won(text: string) {
    phase = 'won';
    draw();
    const off = Math.abs(good! - SIZE[0]);
    note(`會扭的都是中間那條。長跟寬一樣，就沒有中間。${off > 0.12 ? `（差 ${Math.round(off * 10)} 公釐，轉久了還是會扭。）` : ''}`);
    shop.offer(text, () => {
      tags.innerHTML = '';
      length = good!;
      whole = WHOLE;
      scene.trim(length);
      shop.pose = FLAT;
      shop.z = REST;
      draw();
      serve();
    });
  }

  const act: Act = {
    enter() {
      scene.dropPhone(true);
      scene.tidy();
      scene.present(true);
      scene.guest.wake(0);
      length = 10.8;
      fallen = [];
      fresh();
    },
    leave() { scene.knife(null); scene.flag(false); scene.trim(99); lap.hidden = true; tags.innerHTML = ''; },
    press() {
      if (phase === 'ready') { shop.hint(null); return 'flick'; }
      if (phase === 'show' && twist < Infinity) fresh(false);
      if (phase !== 'knife') return false;
      grabbed = length;
      shop.hint(null);
      return 'slide';
    },
    slide(_dx, dy, done) {
      if (phase !== 'knife') return;
      const to = limit(grabbed - (dy / scene.scale()) * 0.75);
      if (Math.floor(to * 2) !== Math.floor(length * 2)) sound.click({ gain: 0.08 });
      length = to;
      scene.knife(knifeAt(), blade);
      draw();
      if (!done) return;
      if (Math.abs(dy) > 5) chop();
      else { shop.tell('上下拖刀子，放開就切'); shop.hint('drag'); }
    },
    weak() { if (phase === 'ready') { shop.lift = 1.2; sound.click(); ask(); } },
    flick(f) { if (phase === 'ready') fly(f); },
    key(code) {
      if (phase === 'show' && twist < Infinity) fresh();
      if (phase !== 'knife') return phase !== 'ready';
      if (code === 'ArrowUp' || code === 'ArrowDown') {
        length = limit(length + (code === 'ArrowUp' ? 0.2 : -0.2));
        scene.knife(knifeAt(), blade);
        draw();
      } else chop();
      return true;
    },
    draw(frame) {
      if (phase === 'knife') {
        shop.held(frame);
      } else if (phase === 'chop') {
        const before = clock;
        clock += frame;
        if (clock < 0.09) scene.knife(knifeAt(), blade * (1 - clock / 0.09));
        if (before < 0.09 && clock >= 0.09) chopped();
        if (clock >= 0.09) scene.knife(clock > 0.75 ? null : length - whole / 2, Math.max(0, clock - 0.25) * 60);
        if (clock > 0.3) shop.y *= Math.exp(-frame * 9);
        if (before < 0.8 && clock >= 0.8) { scene.flag(true); sound.pluck('B4', { gain: 0.16 }); }
        if (clock > 0.95) { phase = 'ready'; ask(); }
      } else if (phase === 'ready') {
        shop.held(frame, size());
      } else if (phase === 'air') {
        // 快要扭的那一下放慢，看得清楚
        const near = Math.abs(clock - twist) < 0.2;
        const before = clock;
        clock += frame * (near ? 0.34 : 0.8);
        if (before < twist && clock >= twist) draw();
        const k = Math.min(clock / track.time, 1);
        shop.pose = slerp(shop.pose, at(track, clock), Math.min(1, clock / 0.09));
        shop.z = Math.max(height(k), reach(shop.pose, size()));
        const now = Math.floor(clock / LAP);
        lap.hidden = now < 1 && clock < twist;
        lap.textContent = clock >= twist ? '扭了' : `${Math.min(now, 3)} 圈`;
        lap.classList.toggle('bad', clock >= twist);
        if (k >= 1) { phase = 'land'; clock = 0; scene.splash(1, [SIZE[0] * 0.56, length * 0.53]); sfx.land(); }
      } else if (phase === 'land') {
        clock += frame;
        const from = track.q.at(-1)!;
        const k = Math.min(clock / 0.17, 1);
        shop.pose = slerp(from, flatten(from), k * k);
        shop.z = reach(shop.pose, size());
        if (clock > 0.45) judge();
      }
      if (tags.firstElementChild) {
        const tip = scene.flagTip();
        (tags.firstElementChild as HTMLElement).style.translate = `calc(${tip.x}px - 50%) ${shop.above(tip.y + 14)}px`;
      }
      shop.show();
    },
  };
  /** 多切那一刀不讓他停在差一點點的地方，三圈之內一定看得到扭 */
  function limit(cm: number) { return Math.min(Math.max(cm, SHORT), good ? good - 1 : LONG); }
  return Object.assign(act, {
    state: () => ({ phase, length, fallen, good, solved: phase === 'won', passed, laps: twist / LAP }),
    set(cm: number) { length = cm; scene.knife(knifeAt(), blade); draw(); },
  });
}
