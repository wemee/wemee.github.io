/** 地圖：圖釘是車，藍點是你。只負責畫，狀態都從 _panel.ts 來 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { haversineDistance, placeOf, type Coords } from '@/lib/parking/geo';
import type { Look } from '@/lib/parking/session';

/** 國土測繪中心的臺灣通用電子地圖：中文路名、巷弄、建築輪廓都有，免 key。只有臺灣 */
const TAIWAN = L.latLngBounds([21.7, 118.1], [26.5, 122.2]);
const NLSC = { url: 'https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}', by: '<a href="https://maps.nlsc.gov.tw/">內政部國土測繪中心</a>' };
// key 鎖在正式網域，本機一律 403
const CARTO = {
  url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_4zfv_1_3166aab0ba8647e03e1fe104',
  by: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
};
/** 人在這麼近以內，就把人和車一起框進來；再遠就看不到路名了 */
const NEARBY_M = 700;

const el = document.querySelector<HTMLElement>('#parking .map')!;
const offline = document.querySelector<HTMLElement>('#parking .offline')!;
/** 看得到路名、也看得到隔壁幾棟的大小。手機窄，放到 18 路名常常被切在外面 */
const close = () => (el.clientWidth < 600 ? 17 : 18);
/** 還不知道任何位置時，先給一張臺灣 */
const MIDDLE: Coords = { lat: 23.75, lng: 120.95 };
const at = (c: Coords): L.LatLngTuple => [c.lat, c.lng];

const map = L.map(el, { scrollWheelZoom: false, zoomControl: false }).setView(at(MIDDLE), 7);
L.control.zoom({ position: 'topright', zoomInTitle: '放大', zoomOutTitle: '縮小' }).addTo(map);
map.attributionControl.setPrefix(false);

/** 尖端指著停車點，圖案在點的上方，路口和建築才不會被蓋住 */
const pin = L.marker([0, 0], {
  title: '車在這裡', alt: '車在這裡', keyboard: false, interactive: false,
  icon: L.divIcon({
    className: 'pin', iconSize: [28, 36], iconAnchor: [14, 36],
    html: `<svg viewBox="0 0 28 36" width="28" height="36" aria-hidden="true">
      <path d="M14 35.2C12.6 30 1.2 23 1.2 13.6a12.8 12.8 0 0 1 25.6 0C26.8 23 15.4 30 14 35.2z" fill="#d3261a" stroke="#fff" stroke-width="1.6"/>
      <path d="M6.6 18.6v-4.2l1.3-.9 1.6-4c.3-.7.8-1 1.5-1h6c.7 0 1.2.3 1.5 1l1.6 4 1.3.9v4.2h-2.1v1.5h-2.2v-1.5h-6.2v1.5H8.7v-1.5zM10 13h8l-1-2.7h-6z" fill="#fff" fill-rule="evenodd"/>
    </svg>`,
  }),
});
const blur = L.circle([0, 0], { radius: 1, color: '#d3261a', weight: 1.5, opacity: 0.7, fillColor: '#d3261a', fillOpacity: 0.06, interactive: false });
const me = L.marker([0, 0], {
  title: '你在這裡', alt: '你在這裡', keyboard: false, interactive: false, zIndexOffset: 10_000,
  icon: L.divIcon({ className: 'me', html: '<i></i>', iconSize: [18, 18], iconAnchor: [9, 9] }),
});

let tiles: L.TileLayer | undefined, source: typeof NLSC | undefined;
function useTiles(place: Coords) {
  const next = TAIWAN.contains(at(place)) ? NLSC : CARTO;
  if (next === source) return;
  tiles?.remove();
  source = next;
  let loaded = 0, failed = 0;
  tiles = L.tileLayer(next.url, { maxZoom: 20, maxNativeZoom: 19, attribution: next.by })
    .on('tileload', () => { if (!loaded++) offline.hidden = true; })
    .on('tileerror', () => { if (++failed === 4 && !loaded) offline.hidden = false; })
    .addTo(map);
}

/** 對準過什麼：同一筆、同一個誤差就不再動，使用者可能正在拖地圖 */
let framed = '';
/** 已經把人框進來過，或使用者自己動過地圖 */
let settled = false;
map.on('dragstart', () => { settled = true; });
el.addEventListener('pointerdown', () => { settled = true; });

function draw({ shown, me: here, phase, visit }: Look) {
  const place = shown && placeOf(shown);
  useTiles(place ?? here ?? MIDDLE);

  if (here) me.setLatLng(at(here)).addTo(map); else me.remove();
  if (place) {
    pin.setLatLng(at(place)).addTo(map);
    blur.setLatLng(at(place)).setRadius(Number.isFinite(place.accuracy) ? place.accuracy : 0).addTo(map);
  } else { pin.remove(); blur.remove(); }

  const frame = `${visit} ${shown?.id} ${place ? `${place.lat} ${place.lng} ${place.accuracy}` : here ? 'me' : phase === 'locating'}`;
  if (frame !== framed) {
    framed = frame;
    settled = phase === 'locating' || phase === 'done';
    map.invalidateSize();
    // 誤差圈比畫面大就縮小到看得到整圈，一眼就知道這個位置不能信
    if (place) map.fitBounds(L.latLng(at(place)).toBounds(Math.min(place.accuracy, 100_000) * 2), { maxZoom: close(), padding: [16, 16], animate: false });
    else if (here) map.setView(at(here), close(), { animate: false });
    // 沒抓到位置還停在上次的地方，會以為車在那裡
    else if (phase !== 'locating') map.setView(at(MIDDLE), 7, { animate: false });
  }
  if (place && here && !settled && haversineDistance(here, place) < NEARBY_M) {
    settled = true;
    map.fitBounds(L.latLngBounds([at(here), at(place)]), { paddingTopLeft: [40, 56], paddingBottomRight: [56, 40], maxZoom: close(), animate: false });
  }
}

new ResizeObserver(() => map.invalidateSize()).observe(el);
addEventListener('parking:look', (event) => draw(event.detail));
if (window.parkingLook) draw(window.parkingLook);
