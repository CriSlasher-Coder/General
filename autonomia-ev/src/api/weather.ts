import type { LonLat } from '../geo/geometry';
import type { WeatherSample } from '../geo/segments';
import { STR } from '../i18n/strings';
import { fetchJson } from './http';

export interface WeatherPoint {
  coord: LonLat;
  /** Distancia desde el origen de la ruta (m). */
  distanceM: number;
  /** Tiempo estimado de viaje hasta este punto (s). */
  etaS: number;
}

interface OpenMeteoHourly {
  time: number[];
  temperature_2m: number[];
  wind_speed_10m: number[];
  wind_direction_10m: number[];
}

interface OpenMeteoResponse {
  hourly: OpenMeteoHourly;
}

const BASE_URL = 'https://api.open-meteo.com/v1/forecast';

/**
 * Clima en varios puntos de la ruta con una sola llamada multi-coordenada a
 * Open-Meteo. Para cada punto se usa la hora pronosticada más cercana a
 * `departure + etaS`.
 */
export async function getWeatherAlongRoute(
  points: WeatherPoint[],
  departure: Date,
  baseUrl = BASE_URL,
): Promise<WeatherSample[]> {
  if (points.length === 0) return [];
  const lats = points.map((p) => p.coord[1].toFixed(4)).join(',');
  const lons = points.map((p) => p.coord[0].toFixed(4)).join(',');
  const url =
    `${baseUrl}?latitude=${lats}&longitude=${lons}` +
    `&hourly=temperature_2m,wind_speed_10m,wind_direction_10m` +
    `&wind_speed_unit=ms&timeformat=unixtime&forecast_days=2`;
  const data = await fetchJson<OpenMeteoResponse | OpenMeteoResponse[]>(url, {
    provider: 'Open-Meteo',
    errorEs: STR.errWeather,
  });
  // Con una sola coordenada la API devuelve un objeto; con varias, un array.
  const list = Array.isArray(data) ? data : [data];

  return points.map((p, i) => {
    const hourly = list[Math.min(i, list.length - 1)].hourly;
    const targetS = departure.getTime() / 1000 + p.etaS;
    let best = 0;
    for (let j = 1; j < hourly.time.length; j++) {
      if (Math.abs(hourly.time[j] - targetS) < Math.abs(hourly.time[best] - targetS)) {
        best = j;
      }
    }
    return {
      distanceM: p.distanceM,
      tempC: hourly.temperature_2m[best],
      windSpeedMps: hourly.wind_speed_10m[best],
      windFromDeg: hourly.wind_direction_10m[best],
    };
  });
}
