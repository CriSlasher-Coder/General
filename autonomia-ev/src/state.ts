import type { ElevationProvider } from './api/elevation';
import type { RoutingProvider } from './api/routing';
import type { WeatherPoint } from './api/weather';
import { downsamplePolyline, type LonLat, type SampledPoint } from './geo/geometry';
import { buildSegments, type WeatherSample } from './geo/segments';
import { smoothElevations } from './geo/smoothing';
import { STR } from './i18n/strings';
import { GASOLINE_KWH_PER_L } from './physics/constants';
import { simulateTrip } from './physics/energyModel';
import type { TripOptions, TripResult, VehicleParams } from './physics/types';
import { kwhToJ } from './units';

export interface Providers {
  routing: RoutingProvider;
  elevation: ElevationProvider;
  weather: (points: WeatherPoint[], departure: Date) => Promise<WeatherSample[]>;
}

export interface CalculationOutput {
  trip: TripResult;
  samples: SampledPoint[];
  /** Perfil suavizado por muestra, o null si la elevación no estuvo disponible. */
  elevationsM: number[] | null;
  warnings: string[];
}

/**
 * Pipeline completo: ruta → remuestreo → elevación (degradable) →
 * clima (degradable) → segmentos → simulación.
 */
export async function runCalculation(
  a: LonLat,
  b: LonLat,
  vehicle: VehicleParams,
  options: TripOptions,
  providers: Providers,
  onProgress: (msg: string) => void = () => {},
): Promise<CalculationOutput> {
  const warnings: string[] = [];

  onProgress(STR.progressRoute);
  const route = await providers.routing.getRoute(a, b);
  const samples = downsamplePolyline(route.coordinates);
  const distances = samples.map((s) => s.distanceM);

  onProgress(STR.progressElevation);
  let elevationsM: number[] | null = null;
  try {
    const raw = await providers.elevation.getElevations(samples.map((s) => s.coord));
    elevationsM = smoothElevations(distances, raw);
  } catch {
    warnings.push(STR.warnNoElevation);
  }

  onProgress(STR.progressWeather);
  let weather: WeatherSample[] | null = null;
  try {
    const totalM = distances[distances.length - 1];
    const points: WeatherPoint[] = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const idx = Math.min(samples.length - 1, Math.round(f * (samples.length - 1)));
      return {
        coord: samples[idx].coord,
        distanceM: samples[idx].distanceM,
        etaS: totalM > 0 ? route.totalDurationS * (samples[idx].distanceM / totalM) : 0,
      };
    });
    weather = await providers.weather(points, new Date());
  } catch {
    warnings.push(STR.warnNoWeather);
  }

  onProgress(STR.progressSimulating);
  const segments = buildSegments(samples, elevationsM, route.annotations, weather);
  const trip = simulateTrip(vehicle, options, segments);
  return { trip, samples, elevationsM, warnings };
}

/**
 * Consumo neto (Wh/km) por intervalo de muestras, para colorear la ruta y
 * el perfil. Agrega los resultados (que pueden venir divididos por la
 * transición PHEV) sobre los intervalos originales usando distancia
 * acumulada. La bencina se convierte a energía de tracción equivalente.
 */
export function perSampleWhPerKm(
  samples: SampledPoint[],
  trip: TripResult,
  vehicle: VehicleParams,
): number[] {
  const iceEff = vehicle.iceEffectiveEff ?? 0.32;
  const out = new Array<number>(Math.max(0, samples.length - 1)).fill(0);
  let segIdx = 0;
  let segUsedM = 0;

  for (let i = 0; i < out.length; i++) {
    const intervalM = samples[i + 1].distanceM - samples[i].distanceM;
    let remainingM = intervalM;
    let energyJ = 0;
    while (remainingM > 1e-6 && segIdx < trip.segments.length) {
      const seg = trip.segments[segIdx];
      const availM = seg.distanceM - segUsedM;
      const takeM = Math.min(availM, remainingM);
      const fuelJ = seg.fuelL * kwhToJ(GASOLINE_KWH_PER_L) * iceEff;
      const segEnergyJ = -seg.batteryDeltaJ + fuelJ;
      energyJ += segEnergyJ * (takeM / seg.distanceM);
      segUsedM += takeM;
      remainingM -= takeM;
      if (segUsedM >= seg.distanceM - 1e-6) {
        segIdx++;
        segUsedM = 0;
      }
    }
    // J/m → Wh/km: 1 J/m = 1000 J/km = 1000/3600 Wh/km.
    out[i] = intervalM > 0 ? (energyJ / intervalM) * (1000 / 3600) : 0;
  }
  return out;
}
