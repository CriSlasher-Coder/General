import type { SegmentInput } from '../physics/types';
import { bearingDeg, type SampledPoint } from './geometry';
import { gradesFromProfile } from './smoothing';

/** Anotaciones por par de coordenadas de la polilínea original (OSRM). */
export interface RouteAnnotations {
  distanceM: number[];
  durationS: number[];
  speedMps: number[];
}

/** Muestra de clima en un punto de la ruta. */
export interface WeatherSample {
  distanceM: number;
  tempC: number;
  windSpeedMps: number;
  windFromDeg: number;
}

const DEFAULT_WEATHER = { tempC: 15, windSpeedMps: 0, windFromDeg: 0 };
const MIN_SPEED_MPS = 1;

/**
 * Combina la ruta remuestreada, el perfil de elevación suavizado, las
 * anotaciones de velocidad de OSRM y las muestras de clima en los
 * `SegmentInput` que consume el modelo físico.
 *
 * `smoothedElevM` puede ser null (elevación no disponible): pendiente 0.
 * `weather` puede ser null o vacío: clima por defecto (15 °C, calma).
 */
export function buildSegments(
  samples: SampledPoint[],
  smoothedElevM: number[] | null,
  annotations: RouteAnnotations,
  weather: WeatherSample[] | null,
): SegmentInput[] {
  const distances = samples.map((s) => s.distanceM);
  const grades = smoothedElevM
    ? gradesFromProfile(distances, smoothedElevM)
    : new Array<number>(samples.length - 1).fill(0);

  const segments: SegmentInput[] = [];
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const distanceM = b.distanceM - a.distanceM;
    if (distanceM <= 0) continue;

    const midM = (a.distanceM + b.distanceM) / 2;
    const w = nearestWeather(weather, midM);
    segments.push({
      distanceM,
      speedMps: Math.max(MIN_SPEED_MPS, averageSpeedMps(annotations, a.sourceIndex, b.sourceIndex)),
      grade: grades[i],
      bearingDeg: bearingDeg(a.coord, b.coord),
      altitudeM: smoothedElevM ? (smoothedElevM[i] + smoothedElevM[i + 1]) / 2 : 0,
      tempC: w.tempC,
      windSpeedMps: w.windSpeedMps,
      windFromDeg: w.windFromDeg,
    });
  }
  return segments;
}

/**
 * Velocidad media (distancia total / tiempo total) sobre los pares de
 * coordenadas originales [fromIdx, toIdx] que cubre el segmento remuestreado.
 */
function averageSpeedMps(
  annotations: RouteAnnotations,
  fromIdx: number,
  toIdx: number,
): number {
  const last = annotations.speedMps.length - 1;
  const start = Math.min(fromIdx, last);
  const end = Math.min(Math.max(toIdx, start), last);
  let dist = 0;
  let dur = 0;
  for (let j = start; j <= end; j++) {
    dist += annotations.distanceM[j];
    dur += annotations.durationS[j];
  }
  if (dur > 0) return dist / dur;
  // Sin duraciones útiles: promedio simple de las velocidades anotadas.
  let sum = 0;
  for (let j = start; j <= end; j++) sum += annotations.speedMps[j];
  return sum / (end - start + 1);
}

function nearestWeather(
  weather: WeatherSample[] | null,
  distanceM: number,
): Pick<WeatherSample, 'tempC' | 'windSpeedMps' | 'windFromDeg'> {
  if (!weather || weather.length === 0) return DEFAULT_WEATHER;
  let best = weather[0];
  for (const w of weather) {
    if (Math.abs(w.distanceM - distanceM) < Math.abs(best.distanceM - distanceM)) {
      best = w;
    }
  }
  return best;
}
