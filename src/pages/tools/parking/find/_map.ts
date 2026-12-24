/** 地圖：哪條路、哪棟建築前面。圖磚會連到別人的伺服器，所以只有找車這一頁有 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Coords } from '@/lib/parking/geo';

/** 國土測繪中心的臺灣通用電子地圖：中文路名、巷弄、建築輪廓都有，免 key。只有臺灣 */
const TAIWAN = L.latLngBounds([21.7, 118.1], [26.5, 122.2]);
const NLSC = { url: 'https://wmts.nlsc.gov.tw/wmts/EMAP/default/GoogleMapsCompatible/{z}/{y}/{x}', by: '<a href="https://maps.nlsc.gov.tw/">內政部國土測繪中心</a>' };
// key 鎖在正式網域，本機一律 403
const CARTO = {
  url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_4zfv_1_3166aab0ba8647e03e1fe104',
  by: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
};

/** 看得到路名、也看得到隔壁幾棟的大小。手機窄，放到 18 路名常常被切在外面 */
const zoomFor = (el: HTMLElement) => (el.clientWidth < 600 ? 17 : 18);
/** 人在這麼近以內，就把人和車一起框進來；再遠就看不到路名了 */
const NEARBY_M = 700;

export function openMap(el: HTMLElement, carIcon: HTMLCanvasElement, onTiles: (ok: boolean) => void) {
  const map = L.map(el, { scrollWheelZoom: false, zoomControl: false }).setView([25.04, 121.56], 17);
  L.control.zoom({ position: 'topright', zoomInTitle: '放大', zoomOutTitle: '縮小' }).addTo(map);
  map.attributionControl.setPrefix(false);
  const { width, height } = carIcon.style, w = parseFloat(width), h = parseFloat(height);
  const icon = L.divIcon({ className: 'pin-car', html: carIcon, iconSize: [w, h], iconAnchor: [w / 2, h / 2] });
  const car = L.marker([0, 0], { icon, title: '車在這裡', alt: '車在這裡', keyboard: false, zIndexOffset: 100 });
  const blur = L.circle([0, 0], { radius: 1, color: '#1c1a2b', weight: 2, opacity: 0.6, fillColor: '#ffc61a', fillOpacity: 0.24, interactive: false });
  const me = L.marker([0, 0], { icon: L.divIcon({ className: 'pin-me', html: '<i></i>', iconSize: [24, 24], iconAnchor: [12, 12] }), title: '你在這裡', alt: '你在這裡', keyboard: false });
  const path = L.polyline([], { color: '#1c1a2b', weight: 4, dashArray: '2 10', interactive: false });
  let tiles: L.TileLayer | undefined;
  let source: typeof NLSC | undefined;
  let framed = false;
  const at = (c: Coords): L.LatLngTuple => [c.lat, c.lng];

  function show(place: Coords & { accuracy: number }) {
    const next = TAIWAN.contains(at(place)) ? NLSC : CARTO;
    if (next !== source) {
      tiles?.remove();
      source = next;
      let loaded = 0, failed = 0;
      tiles = L.tileLayer(next.url, { maxZoom: 20, maxNativeZoom: 19, attribution: next.by })
        .on('tileload', () => { if (!loaded++) onTiles(true); })
        .on('tileerror', () => { if (++failed === 4 && !loaded) onTiles(false); })
        .addTo(map);
    }
    framed = false;
    map.invalidateSize();
    map.setView(at(place), zoomFor(el), { animate: false });
    car.setLatLng(at(place)).addTo(map);
    if (place.accuracy > 6 && Number.isFinite(place.accuracy)) blur.setLatLng(at(place)).setRadius(place.accuracy).addTo(map);
    else blur.remove();
  }
  /** 你在哪。close：把人和車一起框進來 */
  function here(fix: Coords | null, meters = Infinity, close = false) {
    if (!fix) { me.remove(); path.remove(); return; }
    me.setLatLng(at(fix)).addTo(map);
    path.setLatLngs([at(fix), car.getLatLng()]).addTo(map);
    if (close || (!framed && meters < NEARBY_M)) {
      framed = true;
      map.fitBounds(L.latLngBounds([at(fix), car.getLatLng()]), { padding: [56, 56], maxZoom: 19 });
    }
  }
  new ResizeObserver(() => map.invalidateSize()).observe(el);
  return { show, here };
}
