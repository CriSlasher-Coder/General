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
