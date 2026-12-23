/** 地圖。按了才載入：圖磚由 CARTO 提供，會連到他們的伺服器 */
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatDistance, type Coords } from '@/lib/parking/geo';

// key 鎖在正式網域，本機一律 403；那時候靠圈圈和虛線一樣看得懂
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png?key=cb1_4zfv_1_3166aab0ba8647e03e1fe104';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

const pin = (className: string, size: number) => L.divIcon({ className, html: '<i></i>', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

export function openMap(el: HTMLElement, car: Coords & { accuracy: number }, onTiles: (ok: boolean) => void) {
  const at: L.LatLngTuple = [car.lat, car.lng];
  const map = L.map(el, { center: at, zoom: 18, scrollWheelZoom: false, zoomSnap: 0.5 });
  let loaded = 0, failed = 0;
  L.tileLayer(TILE_URL, { maxZoom: 20, attribution: TILE_ATTRIBUTION })
    .on('tileload', () => { if (!loaded++) onTiles(true); })
    .on('tileerror', () => { if (++failed === 4 && !loaded) onTiles(false); })
    .addTo(map);

  // 沒有圖磚也有遠近：每一圈寫著幾公尺
  for (const r of [25, 50, 100, 200, 400]) {
    L.circle(at, { radius: r, color: '#f6f3ea', weight: 2, opacity: 0.55, dashArray: '3 9', fill: false, interactive: false }).addTo(map);
    const north = L.latLng(at).toBounds(r * 2).getNorth();
    L.marker([north, car.lng], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'ring-label', html: `<span>${formatDistance(r)}</span>`, iconSize: [90, 20], iconAnchor: [45, 10] }) }).addTo(map);
  }
  if (car.accuracy > 10 && Number.isFinite(car.accuracy)) L.circle(at, { radius: car.accuracy, color: '#ffc61a', weight: 0, fillOpacity: 0.12, interactive: false }).addTo(map);
  L.marker(at, { icon: pin('pin-car', 40), title: '車在這裡', alt: '車在這裡' }).addTo(map);
  requestAnimationFrame(() => map.invalidateSize());

  let me: L.Marker | undefined;
  let path: L.Polyline | undefined;
  return {
    /** 你在哪。第一次會把兩個點都框進來 */
    me(here: Coords) {
      const spot: L.LatLngTuple = [here.lat, here.lng];
      if (me && path) { me.setLatLng(spot); path.setLatLngs([spot, at]); return; }
      path = L.polyline([spot, at], { color: '#ffc61a', weight: 5, dashArray: '14 12', lineCap: 'butt' }).addTo(map);
      me = L.marker(spot, { icon: pin('pin-me', 22), title: '你在這裡', alt: '你在這裡' }).addTo(map);
      map.fitBounds(L.latLngBounds([spot, at]), { padding: [48, 48], maxZoom: 19 });
    },
    close: () => map.remove(),
  };
}
