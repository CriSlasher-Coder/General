/**
 * Providers sintéticos para desarrollo y pruebas sin red (`?mock=1`).
 * Generan una ruta casi recta entre A y B con velocidades de carretera,
 * un perfil de elevación con un cordón montañoso al medio y clima suave
 * con viento del oeste.
 */
import { cumulativeDistanceM, haversineM, type LonLat } from '../geo/geometry';
import type { ElevationProvider } from './elevation';
import type { RouteResult, RoutingProvider } from './routing';
import type { WeatherPoint } from './weather';
import type { WeatherSample } from '../geo/segments';

export class MockRoutingProvider implements RoutingProvider {
  async getRoute(a: LonLat, b: LonLat): Promise<RouteResult> {
    const n = 300;
    const coordinates: LonLat[] = Array.from({ length: n }, (_, i) => {
      const t = i / (n - 1);
      // Leve curvatura para que no sea una recta perfecta.
      const bow = Math.sin(t * Math.PI) * 0.02;
      return [a[0] + (b[0] - a[0]) * t + bow, a[1] + (b[1] - a[1]) * t];
    });
    const cum = cumulativeDistanceM(coordinates);
    const distanceM: number[] = [];
    const durationS: number[] = [];
    const speedMps: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      const d = cum[i + 1] - cum[i];
      const t = i / (n - 2);
      // Ciudad en los extremos (~14 m/s), autopista al medio (~33 m/s).
      const v = 14 + 19 * Math.min(1, Math.sin(t * Math.PI) * 2);
      distanceM.push(d);
      speedMps.push(v);
      durationS.push(d / v);
    }
    return {
      coordinates,
      annotations: { distanceM, durationS, speedMps },
      totalDistanceM: cum[n - 1],
      totalDurationS: durationS.reduce((s, x) => s + x, 0),
    };
  }
}

export class MockElevationProvider implements ElevationProvider {
  async getElevations(coords: LonLat[]): Promise<number[]> {
    if (coords.length === 0) return [];
    const cum = cumulativeDistanceM(coords);
    const total = cum[cum.length - 1] || 1;
    return cum.map((d) => {
      const t = d / total;
      // Cordón montañoso de 600 m centrado en el 60 % del trayecto.
      const ridge = 600 * Math.exp(-(((t - 0.6) / 0.15) ** 2));
      const rolling = 40 * Math.sin(t * 40);
      return 480 + ridge + rolling - 400 * t; // baja hacia el destino
    });
  }
}

export async function mockWeatherAlongRoute(
  points: WeatherPoint[],
): Promise<WeatherSample[]> {
  return points.map((p) => ({
    distanceM: p.distanceM,
    tempC: 17,
    windSpeedMps: 5,
    windFromDeg: 270, // viento del oeste
  }));
}

/** Distancia A→B del mock, útil para sanity checks. */
export function mockStraightDistanceM(a: LonLat, b: LonLat): number {
  return haversineM(a, b);
}
