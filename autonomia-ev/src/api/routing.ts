import type { LonLat } from '../geo/geometry';
import type { RouteAnnotations } from '../geo/segments';
import { STR } from '../i18n/strings';
import { ApiError, fetchJson } from './http';

export interface RouteResult {
  /** Polilínea de la ruta, [lon, lat]. */
  coordinates: LonLat[];
  /** Anotaciones por par de coordenadas consecutivas. */
  annotations: RouteAnnotations;
  totalDistanceM: number;
  totalDurationS: number;
}

export interface RoutingProvider {
  getRoute(a: LonLat, b: LonLat): Promise<RouteResult>;
}

interface OsrmResponse {
  code: string;
  routes?: {
    distance: number;
    duration: number;
    geometry: { coordinates: [number, number][] };
    legs: {
      annotation: { distance: number[]; duration: number[]; speed: number[] };
    }[];
  }[];
}

const OSRM_BASE = 'https://router.project-osrm.org';

/**
 * Servidor demo público de OSRM. La velocidad anotada por segmento proviene
 * del perfil de conducción de OSM (maxspeed legal + defaults por clase de
 * vía), que es justamente la velocidad esperable por tramo.
 */
export class OsrmProvider implements RoutingProvider {
  constructor(private readonly baseUrl = OSRM_BASE) {}

  async getRoute(a: LonLat, b: LonLat): Promise<RouteResult> {
    const coords = `${a[0]},${a[1]};${b[0]},${b[1]}`;
    const url =
      `${this.baseUrl}/route/v1/driving/${coords}` +
      `?overview=full&geometries=geojson&annotations=distance,duration,speed`;
    const data = await fetchJson<OsrmResponse>(url, {
      provider: 'OSRM',
      errorEs: STR.errRouting,
    });
    if (data.code !== 'Ok' || !data.routes?.length) {
      throw new ApiError('OSRM', null, STR.errNoRoute);
    }
    const route = data.routes[0];
    const annotations: RouteAnnotations = { distanceM: [], durationS: [], speedMps: [] };
    for (const leg of route.legs) {
      annotations.distanceM.push(...leg.annotation.distance);
      annotations.durationS.push(...leg.annotation.duration);
      annotations.speedMps.push(...leg.annotation.speed);
    }
    return {
      coordinates: route.geometry.coordinates as LonLat[],
      annotations,
      totalDistanceM: route.distance,
      totalDurationS: route.duration,
    };
  }
}
