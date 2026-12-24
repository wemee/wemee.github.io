/** 第一頁：打開就記，然後說記好了沒、差幾公尺。整支塞在 HTML 裡，不等任何檔案 */
import { formatClock, formatRelativeTime, placeOf, POOR_ACCURACY_M, type ParkingRecord } from '@/lib/parking/geo';
import { cleanLabel } from '@/lib/parking/label';
import { createQuick, type Look } from '@/lib/parking/quick';
import { touch } from '@/lib/tools/recent';
import { read, write } from '@/lib/kit/store';

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const box = $('#now'), top = $('#top'), big = $('#big'), unit = $('#unit'), line = $('#line');
const go = $<HTMLButtonElement>('#go'), noteButton = $('#note'), find = $<HTMLAnchorElement>('#find'), last = $('#last');
const form = $<HTMLFormElement>('#slip'), input = $<HTMLInputElement>('#slip input'), nudge = $('#nudge');

const TROUBLE = {
  denied: '瀏覽器沒有讓這個網站看位置。到瀏覽器的網站設定，把「位置」改成允許。',
  nosignal: '這裡收不到 GPS，地下室常常這樣。寫幾個字，回來才找得到。',
  unsupported: '這個瀏覽器沒有定位功能。寫幾個字，回來才找得到。',
};

/** 他按了「寫幾個字」 */
let writing = false;

/** 底色：綠＝夠近，黃＝到附近要找一下，紅＝靠它找不到 */
const toneOf = (accuracy: number) => (accuracy <= 20 ? 'good' : accuracy <= POOR_ACCURACY_M ? 'fair' : 'poor');
const ago = (r: ParkingRecord) => `${formatClock(r.timestamp)}，${formatRelativeTime(r.timestamp, Date.now())}`;

function render(look: Look) {
  const { mode, record, trouble, improving, earlier, car, stored } = look;
  const place = record && placeOf(record), label = record?.label ?? '';
  let tone = 'wait', words = ['', '', '', ''];
  if (mode === 'first') words = ['停車位置記錄器', '停好車，按一下', '', '手機問要不要給位置，按「允許」。下次起一打開就自動記，不用再按。'];
  else if (mode === 'finding') words = ['剛剛還在找車', '這次沒記', '', '打開時不會自動記。找到車、又停到新的地方了，再按一下。'];
  else if (mode === 'seeking') words = [formatClock(record!.timestamp), '抓位置中', '', '先別關，通常幾秒就好。'];
  else if (place) {
    tone = toneOf(place.accuracy);
    words = [earlier ? `${formatRelativeTime(record!.timestamp, Date.now())}記好了` : `記好了　${formatClock(record!.timestamp)}`, String(place.accuracy), '公尺誤差',
      label ? `寫著「${label}」。` : tone === 'poor' ? '誤差很大，光靠它找不到車。寫幾個字比較保險。' : improving ? '還會再準一點，要走也可以了。' : '可以關了。'];
  } else {
    tone = label ? 'fair' : 'poor';
    words = [label ? `記好了　${formatClock(record!.timestamp)}` : formatClock(record!.timestamp), label || '沒記到位置', '', label ? '只有字，沒有位置。' : improving ? `${TROUBLE.nosignal}還在繼續試。` : TROUBLE[trouble ?? 'nosignal']];
  }
  if (!stored) { tone = 'poor'; words[0] = '這個瀏覽器不讓我存'; words[3] = '關掉就會忘記，先截圖。多半是開了無痕視窗。'; }

  box.dataset.tone = tone;
  [top, big, unit, line].forEach((el, i) => { if (el.textContent !== words[i]) el.textContent = words[i]; });
  big.toggleAttribute('data-number', !!place);
  big.style.setProperty('--n', String(Math.max(2.6, words[1].length)));
  go.hidden = mode === 'seeking' || (mode === 'saved' && !earlier) || (mode === 'lost' && (improving || !!label));
  go.textContent = mode === 'first' ? '記下這裡' : mode === 'finding' ? '停好了，記這裡' : mode === 'lost' ? '再抓一次' : '重記，車在這裡';
  const needed = !!record && !label && (tone === 'poor' || mode === 'lost');
  form.hidden = !record || !(writing || needed);
  noteButton.hidden = !record || !form.hidden || mode === 'seeking';
  noteButton.textContent = label ? '改字' : '寫幾個字';
  // 從來沒停過就沒有車可以找
  find.hidden = !car && !record;
  last.textContent = car && car !== record && !earlier ? `上次 ${ago(car)}` : '';
  document.title = place && !earlier ? `記好了，誤差 ${place.accuracy} 公尺` : title;
}
const title = document.title;

const quick = createQuick(render);
quick.open();
touch('parking');

go.addEventListener('click', () => { writing = false; quick.park(); });
noteButton.addEventListener('click', () => { writing = true; form.hidden = false; noteButton.hidden = true; input.focus(); });
// 正在打字的時候抓到位置了，不能把格子收走
input.addEventListener('focus', () => { writing = true; });
form.addEventListener('submit', (event) => {
  event.preventDefault();
  writing = false;
  input.blur();
  quick.write(cleanLabel(input.value));
});
find.addEventListener('click', () => quick.find());

// 手機鎖起來再打開，跟重新打開一樣
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return quick.quit();
  writing = false;
  input.value = '';
  quick.open();
});
// 從找車頁按上一頁回來，瀏覽器可能直接拿出凍結的舊畫面
addEventListener('pageshow', (event) => { if (event.persisted) quick.open(); });

/* iPhone 會清掉七天沒被點過的網站（WebKit 的防追蹤），光是打開不算點過 */
const TAP_KEY = 'wemee:parking:tap', PATIENCE = 4 * 86_400_000;
const tapped = read(TAP_KEY, 0, Number.isFinite);
if (!tapped) write(TAP_KEY, Date.now());
nudge.hidden = !(/iPhone|iPad/.test(navigator.userAgent) && tapped && Date.now() - tapped > PATIENCE);
addEventListener('click', () => { write(TAP_KEY, Date.now()); nudge.hidden = true; });
