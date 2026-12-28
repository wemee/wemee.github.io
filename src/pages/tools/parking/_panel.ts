/** 地圖以外的一切：按鈕、狀態、歷史清單。整支塞在 HTML 裡，地圖還沒載到（或載不到）也能按「停車」 */
import { formatClock, formatDateHeading, formatDistance, googleMapsWalkUrl, haversineDistance, placeOf, type ParkingRecord } from '@/lib/parking/geo';
import { cleanLabel } from '@/lib/parking/label';
import { createParking, type Look } from '@/lib/parking/session';
import { STORAGE_KEY } from '@/lib/parking/store';

declare global {
  interface Window { parkingLook?: Look }
  interface WindowEventMap { 'parking:look': CustomEvent<Look> }
}

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(`#parking ${q}`)!;
const title = $('.title'), detail = $('.detail'), label = $('.label');
const park = $<HTMLButtonElement>('.park'), acts = $('.acts'), walk = $<HTMLAnchorElement>('.walk'), note = $<HTMLButtonElement>('.note'), erase = $<HTMLButtonElement>('.erase');
const form = $<HTMLFormElement>('form'), input = $<HTMLInputElement>('input');
const past = $('.past'), list = $('.past ul'), more = $<HTMLButtonElement>('.more');

/** 清單先放幾筆 */
const FEW = 10;
/** 自己的位置誤差比這大，就不要說離車幾公尺 */
const ROUGH_ME_M = 100;

const PROBLEM = {
  denied: '瀏覽器沒有讓這個網站看位置。請到瀏覽器的網站設定，把「位置」改成允許。',
  nosignal: '這裡收不到 GPS，地下室常常這樣。再按一次「停車」，或寫備註，例如 B2 C17。',
  unsupported: '這個瀏覽器沒有定位功能，請寫備註，例如 B2 C17。',
};

let look: Look, writing = false, all = false, listed = '';
const put = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
const when = (r: ParkingRecord) => `${formatDateHeading(r.timestamp, Date.now())} ${formatClock(r.timestamp)}`;
const blur = (meters: number) => `誤差 ${formatDistance(meters)}`;

function words({ shown, me, phase, problem, stored }: Look): [string, string] {
  if (!stored) return ['沒有存起來', '這個瀏覽器不讓我存，關掉就會忘記，請先截圖。多半是開了無痕視窗。'];
  if (!shown) return ['停好車，按「停車」', problem === 'denied' ? PROBLEM.denied : '第一次會問要不要給位置，請按「允許」。'];
  const place = placeOf(shown);
  if (phase === 'locating') return ['定位中…', place ? blur(place.accuracy) : '還沒抓到位置，先別關'];
  if (phase === 'done') return [`已記錄 ${formatClock(shown.timestamp)}`, blur(place!.accuracy)];
  if (phase === 'lost') return ['沒抓到位置', shown.label ? '只記了時間和備註。' : PROBLEM[problem ?? 'nosignal']];
  if (!place) return [`${when(shown)} 停的`, '那次沒抓到位置。'];
  let away = '';
  if (me && me.accuracy <= ROUGH_ME_M) {
    const meters = haversineDistance(me, place);
    away = meters <= Math.max(10, place.accuracy, me.accuracy) ? '，就在你附近' : `，離你 ${formatDistance(meters)}`;
  } else if (problem === 'denied') away = '。沒有位置權限，看不到你在哪';
  return [`${when(shown)} 停的`, blur(place.accuracy) + away];
}

function row(r: ParkingRecord) {
  const li = document.createElement('li'), button = document.createElement('button');
  button.type = 'button';
  if (r.id === look.shown?.id) button.setAttribute('aria-current', 'true');
  const [time, text, far] = ['b', 'span', 'small'].map((tag) => button.appendChild(document.createElement(tag)));
  const place = placeOf(r);
  time.textContent = when(r);
  text.textContent = r.label;
  far.textContent = place ? blur(place.accuracy) : '沒有位置';
  button.addEventListener('click', () => {
    writing = false;
    session.show(r.id);
    $('.map').scrollIntoView({ block: 'nearest' });
  });
  li.append(button);
  return li;
}

function render(next: Look) {
  look = next;
  const { shown, phase, records } = look, place = shown && placeOf(shown);
  const [first, second] = words(look);
  put(title, first);
  put(detail, second);
  put(label, shown?.label ?? '');
  $('.status').dataset.phase = look.stored ? phase : 'lost';

  park.disabled = phase === 'locating';
  acts.hidden = !shown;
  walk.hidden = !place;
  if (place) walk.href = googleMapsWalkUrl(place);
  put(note, shown?.label ? '改備註' : '備註');
  erase.disabled = note.disabled = phase === 'locating';
  // 沒抓到位置，剩下能做的就是寫字，直接把格子打開
  form.hidden = !shown || !(writing || (phase === 'lost' && !shown.label));

  past.hidden = !records.length;
  more.hidden = all || records.length <= FEW;
  put(more, `看全部 ${records.length} 筆`);
  // 定位一直在更新，清單沒變就不要重畫，不然按到一半的按鈕會被換掉
  const now = JSON.stringify([records, shown?.id, all]);
  if (now !== listed) {
    listed = now;
    list.replaceChildren(...records.slice(0, all ? undefined : FEW).map(row));
  }

  window.parkingLook = look;
  dispatchEvent(new CustomEvent('parking:look', { detail: look }));
}

const session = createParking(render);

park.addEventListener('click', () => { writing = false; input.value = ''; session.park(); });
note.addEventListener('click', () => {
  writing = !!form.hidden;
  input.value = look.shown?.label ?? '';
  render(look);
  if (writing) input.focus();
});
// 正在打字的時候畫面更新，不能把格子收走
input.addEventListener('focus', () => { writing = true; });
form.addEventListener('submit', (event) => {
  event.preventDefault();
  writing = false;
  input.blur();
  session.write(cleanLabel(input.value));
});
erase.addEventListener('click', () => {
  if (look.shown && confirm(`刪除「${when(look.shown)}」這一筆？`)) { writing = false; session.remove(); }
});
more.addEventListener('click', () => { all = true; render(look); });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return session.hide();
  writing = false;
  session.open();
});
// 從 Google 地圖按上一頁回來，瀏覽器可能直接拿出凍結的舊畫面
addEventListener('pageshow', (event) => { if (event.persisted) session.open(); });
addEventListener('storage', (event) => { if (event.key === STORAGE_KEY) session.reload(); });

session.open();
