import type { LonLat } from '../geo/geometry';
import { STR } from '../i18n/strings';
import { fetchJson } from './http';

export interface GeocodeResult {
  displayName: string;
  coord: LonLat;
}

interface NominatimItem {
  display_name: string;
  lat: string;
  lon: string;
}

const BASE_URL = 'https://nominatim.openstreetmap.org';

/**
 * Búsqueda de direcciones en Nominatim. Política de uso: máximo 1 req/s
 * (el llamador debe aplicar debounce) y el navegador envía Referer, que
 * sirve como identificación.
 */
export async function geocode(query: string, baseUrl = BASE_URL): Promise<GeocodeResult[]> {
  const url = `${baseUrl}/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=5`;
  const items = await fetchJson<NominatimItem[]>(url, {
    provider: 'Nominatim',
    errorEs: STR.errGeocoding,
  });
  return items.map((it) => ({
    displayName: it.display_name,
    coord: [parseFloat(it.lon), parseFloat(it.lat)] as LonLat,
  }));
}

/**
 * Geocodificación inversa: coordenada → dirección legible. Se usa para
 * mostrar el nombre del lugar cuando el usuario fija un punto en el mapa o
 * con su ubicación actual.
 */
export async function reverseGeocode(coord: LonLat, baseUrl = BASE_URL): Promise<string> {
  const [lon, lat] = coord;
  const url = `${baseUrl}/reverse?lat=${lat}&lon=${lon}&format=jsonv2&zoom=18`;
  const item = await fetchJson<{ display_name?: string }>(url, {
    provider: 'Nominatim',
    errorEs: STR.errGeocoding,
  });
  return item.display_name ?? `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
}
