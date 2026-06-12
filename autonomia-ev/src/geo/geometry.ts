import { degToRad, radToDeg } from '../units';

/** Coordenada [lon, lat] como la entrega GeoJSON/OSRM. */
export type LonLat = [number, number];

const EARTH_RADIUS_M = 6_371_000;

/** Distancia haversine en metros entre dos puntos [lon, lat]. */
export function haversineM(a: LonLat, b: LonLat): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const dLat = degToRad(lat2 - lat1);
  const dLon = degToRad(lon2 - lon1);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(degToRad(lat1)) * Math.cos(degToRad(lat2)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Rumbo inicial en grados (0 = norte, 90 = este) desde a hacia b. */
export function bearingDeg(a: LonLat, b: LonLat): number {
  const [lon1, lat1] = a;
  const [lon2, lat2] = b;
  const phi1 = degToRad(lat1);
  const phi2 = degToRad(lat2);
  const dLon = degToRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (radToDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Distancia acumulada en metros para cada punto de la polilínea. */
export function cumulativeDistanceM(coords: LonLat[]): number[] {
  const out = new Array<number>(coords.length);
  out[0] = 0;
  for (let i = 1; i < coords.length; i++) {
    out[i] = out[i - 1] + haversineM(coords[i - 1], coords[i]);
  }
  return out;
}

export interface SampledPoint {
  coord: LonLat;
  /** Distancia desde el origen de la ruta, en metros. */
  distanceM: number;
  /** Índice del punto original de la polilínea inmediatamente anterior o igual. */
  sourceIndex: number;
}

/**
 * Remuestrea la polilínea a paso uniforme `max(minStepM, total/maxSamples)`,
 * interpolando linealmente entre vértices. Siempre incluye el primer y el
 * último punto. `sourceIndex` permite mapear cada muestra de vuelta a los
 * segmentos originales (p. ej. para promediar velocidades de OSRM).
 */
export function downsamplePolyline(
  coords: LonLat[],
  maxSamples = 200,
  minStepM = 100,
): SampledPoint[] {
  if (coords.length < 2) {
    return coords.map((coord) => ({ coord, distanceM: 0, sourceIndex: 0 }));
  }
  const cum = cumulativeDistanceM(coords);
  const totalM = cum[cum.length - 1];
  const stepM = Math.max(minStepM, totalM / maxSamples);

  const samples: SampledPoint[] = [
    { coord: coords[0], distanceM: 0, sourceIndex: 0 },
  ];
  let srcIdx = 0;
  for (let d = stepM; d < totalM; d += stepM) {
    while (srcIdx < coords.length - 2 && cum[srcIdx + 1] < d) srcIdx++;
    const segLen = cum[srcIdx + 1] - cum[srcIdx];
    const t = segLen > 0 ? (d - cum[srcIdx]) / segLen : 0;
    const [lon1, lat1] = coords[srcIdx];
    const [lon2, lat2] = coords[srcIdx + 1];
    samples.push({
      coord: [lon1 + (lon2 - lon1) * t, lat1 + (lat2 - lat1) * t],
      distanceM: d,
      sourceIndex: srcIdx,
    });
  }
  samples.push({
    coord: coords[coords.length - 1],
    distanceM: totalM,
    sourceIndex: coords.length - 2,
  });
  return samples;
}
