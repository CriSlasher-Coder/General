import { describe, expect, it } from 'vitest';
import {
  MockElevationProvider,
  MockRoutingProvider,
  mockWeatherAlongRoute,
} from './api/mock';
import type { LonLat } from './geo/geometry';
import type { TripOptions, VehicleParams } from './physics/types';
import { perSampleWhPerKm, runCalculation, type Providers } from './state';

const SANTIAGO: LonLat = [-70.6506, -33.4378];
const VALPARAISO: LonLat = [-71.6273, -33.0382];

const providers: Providers = {
  routing: new MockRoutingProvider(),
  elevation: new MockElevationProvider(),
  weather: mockWeatherAlongRoute,
};

const MODEL3: VehicleParams = {
  powertrain: 'ev',
  massKg: 1765,
  cd: 0.23,
  frontalAreaM2: 2.22,
  crr: 0.009,
  drivetrainEff: 0.9,
  regenEff: 0.65,
  maxRegenPowerW: 80_000,
  batteryCapacityKwh: 57.5,
};

const OPTS: TripOptions = { initialSocPct: 90, extraLoadKg: 75, hvac: 'auto' };

describe('runCalculation (pipeline completo con providers mock)', () => {
  it('Santiago → Valparaíso con un Model 3: resultado plausible', async () => {
    const stages: string[] = [];
    const out = await runCalculation(
      SANTIAGO,
      VALPARAISO,
      MODEL3,
      OPTS,
      providers,
      (msg) => stages.push(msg),
    );
    expect(out.warnings).toEqual([]);
    expect(stages.length).toBeGreaterThanOrEqual(4);

    const trip = out.trip;
    // Ruta mock ≈ distancia en línea recta (~100 km) con leve curvatura.
    expect(trip.totalDistanceM).toBeGreaterThan(95_000);
    expect(trip.totalDistanceM).toBeLessThan(130_000);
    // Sanity: un Model 3 gasta 10–25 kWh en ~100 km con cordón montañoso.
    const kwh = trip.batteryUsedJ / 3_600_000;
    expect(kwh).toBeGreaterThan(8);
    expect(kwh).toBeLessThan(25);
    expect(trip.feasible).toBe(true);
    expect(trip.arrivalSocPct).toBeLessThan(90);
    expect(trip.arrivalSocPct).toBeGreaterThan(50);
    // El perfil mock tiene cordón y bajada: hubo regeneración.
    expect(trip.breakdown.regenJ).toBeGreaterThan(0);

    // Intensidades por muestra para colorear ruta y perfil.
    const wh = perSampleWhPerKm(out.samples, trip, MODEL3);
    expect(wh).toHaveLength(out.samples.length - 1);
    expect(wh.some((v) => v < 0)).toBe(true); // tramos regenerando
    expect(wh.some((v) => v > 100)).toBe(true); // tramos exigentes
    // La energía agregada por muestras cuadra con el total del viaje.
    let totalJ = 0;
    for (let i = 0; i < wh.length; i++) {
      const dM = out.samples[i + 1].distanceM - out.samples[i].distanceM;
      totalJ += wh[i] * 3.6 * dM; // Wh/km · m → J
    }
    expect(totalJ).toBeCloseTo(trip.batteryUsedJ, -Math.log10(trip.batteryUsedJ * 0.01));
  });

  it('PHEV Song Pro con poca batería usa bencina en el mismo viaje', async () => {
    const songPro: VehicleParams = {
      powertrain: 'phev',
      massKg: 1865,
      cd: 0.31,
      frontalAreaM2: 2.65,
      crr: 0.011,
      drivetrainEff: 0.9,
      regenEff: 0.55,
      maxRegenPowerW: 30_000,
      batteryCapacityKwh: 18.3,
      socFloorPct: 25,
      fuelTankL: 60,
      iceEffectiveEff: 0.34,
    };
    const out = await runCalculation(
      SANTIAGO,
      VALPARAISO,
      songPro,
      { ...OPTS, initialSocPct: 60 },
      providers,
    );
    expect(out.trip.feasible).toBe(true);
    expect(out.trip.evRangeEndM).toBeDefined();
    expect(out.trip.fuelUsedL!).toBeGreaterThan(1);
    expect(out.trip.arrivalSocPct).toBeGreaterThanOrEqual(24.9);
  });
});
