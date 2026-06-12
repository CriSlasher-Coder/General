import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LonLat } from '../geo/geometry';

export interface MapController {
  /** Notifica cada vez que cambian origen/destino. */
  onPointsChange(cb: (a: LonLat | null, b: LonLat | null) => void): void;
  getPoints(): { a: LonLat | null; b: LonLat | null };
  setPoint(which: 'a' | 'b', coord: LonLat): void;
  clearPoints(): void;
  /** Dibuja la ruta como tramos coloreados; `colors[i]` pinta samples[i]→[i+1]. */
  drawRoute(sampleCoords: LonLat[], colors: string[]): void;
  clearRoute(): void;
  fitRoute(): void;
}

function dotIcon(color: string, label: string): L.DivIcon {
  return L.divIcon({
    className: 'marker-dot-wrap',
    html: `<div class="marker-dot" style="background:${color}"></div><div class="marker-label">${label}</div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

export function createMap(container: HTMLElement): MapController {
  const map = L.map(container).setView([-33.45, -70.66], 9); // Santiago de Chile
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);

  let markerA: L.Marker | null = null;
  let markerB: L.Marker | null = null;
  let routeLayer: L.LayerGroup | null = null;
  let cb: ((a: LonLat | null, b: LonLat | null) => void) | null = null;

  const toLonLat = (ll: L.LatLng): LonLat => [ll.lng, ll.lat];
  const notify = (): void => {
    cb?.(
      markerA ? toLonLat(markerA.getLatLng()) : null,
      markerB ? toLonLat(markerB.getLatLng()) : null,
    );
  };

  const createMarker = (latlng: L.LatLng, which: 'a' | 'b'): L.Marker => {
    const m = L.marker(latlng, {
      draggable: true,
      icon: which === 'a' ? dotIcon('#16a34a', 'Origen') : dotIcon('#dc2626', 'Destino'),
    }).addTo(map);
    m.on('dragend', notify);
    return m;
  };

  map.on('click', (e: L.LeafletMouseEvent) => {
    if (!markerA) {
      markerA = createMarker(e.latlng, 'a');
    } else if (!markerB) {
      markerB = createMarker(e.latlng, 'b');
    } else {
      // Ambos puestos: mueve el más cercano al clic.
      const dA = map.distance(e.latlng, markerA.getLatLng());
      const dB = map.distance(e.latlng, markerB.getLatLng());
      (dA <= dB ? markerA : markerB).setLatLng(e.latlng);
    }
    notify();
  });

  return {
    onPointsChange(fn) {
      cb = fn;
    },
    getPoints() {
      return {
        a: markerA ? toLonLat(markerA.getLatLng()) : null,
        b: markerB ? toLonLat(markerB.getLatLng()) : null,
      };
    },
    setPoint(which, coord) {
      const latlng = L.latLng(coord[1], coord[0]);
      if (which === 'a') {
        if (markerA) markerA.setLatLng(latlng);
        else markerA = createMarker(latlng, 'a');
      } else {
        if (markerB) markerB.setLatLng(latlng);
        else markerB = createMarker(latlng, 'b');
      }
      map.panTo(latlng);
      notify();
    },
    clearPoints() {
      markerA?.remove();
      markerB?.remove();
      markerA = null;
      markerB = null;
      this.clearRoute();
      notify();
    },
    drawRoute(sampleCoords, colors) {
      this.clearRoute();
      const group = L.layerGroup();
      for (let i = 0; i < sampleCoords.length - 1 && i < colors.length; i++) {
        L.polyline(
          [
            [sampleCoords[i][1], sampleCoords[i][0]],
            [sampleCoords[i + 1][1], sampleCoords[i + 1][0]],
          ],
          { color: colors[i], weight: 5, opacity: 0.9 },
        ).addTo(group);
      }
      group.addTo(map);
      routeLayer = group;
    },
    clearRoute() {
      routeLayer?.remove();
      routeLayer = null;
    },
    fitRoute() {
      if (markerA && markerB) {
        map.fitBounds(L.latLngBounds(markerA.getLatLng(), markerB.getLatLng()).pad(0.2));
      }
    },
  };
}

/** Color por intensidad de consumo neto (Wh/km): verde=regen → rojo=alto. */
export function consumptionColor(whPerKm: number): string {
  if (whPerKm < 0) return '#16a34a'; // regenerando
  if (whPerKm < 100) return '#84cc16';
  if (whPerKm < 180) return '#eab308';
  if (whPerKm < 280) return '#f97316';
  return '#dc2626';
}
