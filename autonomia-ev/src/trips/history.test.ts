import { describe, expect, it } from 'vitest';
import { calibrationFor, type TripRecord } from './history';

function rec(over: Partial<TripRecord> & { vehicleKey: string }): TripRecord {
  return {
    id: Math.random().toString(36).slice(2),
    createdAt: new Date().toISOString(),
    origin: { coord: [-70.6, -33.4], label: 'A' },
    destination: { coord: [-71.6, -33.0], label: 'B' },
    vehicleLabel: 'Test',
    powertrain: 'ev',
    distanceKm: 100,
    predicted: { kwhPer100Km: 15, arrivalSocPct: 50, avgSpeedKmh: 90, calibrationUsed: 1 },
    ...over,
  };
}

describe('calibrationFor', () => {
  it('sin viajes con resultado: factor 1, count 0', () => {
    const out = calibrationFor([rec({ vehicleKey: 'x' })], 'x');
    expect(out).toEqual({ factor: 1, count: 0 });
  });

  it('un viaje: factor = real / predicho base', () => {
    const r = rec({
      vehicleKey: 'tesla|m3',
      predicted: { kwhPer100Km: 15, arrivalSocPct: 50, avgSpeedKmh: 90, calibrationUsed: 1 },
      actual: { kwhPer100Km: 18, arrivalSocPct: 45, avgSpeedKmh: 88 },
    });
    const out = calibrationFor([r], 'tesla|m3');
    expect(out.factor).toBeCloseTo(18 / 15, 6);
    expect(out.count).toBe(1);
  });

  it('recupera la predicción base cuando ya venía calibrada', () => {
    // Predicción mostrada 16.5 con cal 1.1 → base 15; real 18 → factor 18/15.
    const r = rec({
      vehicleKey: 'tesla|m3',
      predicted: { kwhPer100Km: 16.5, arrivalSocPct: 50, avgSpeedKmh: 90, calibrationUsed: 1.1 },
      actual: { kwhPer100Km: 18, arrivalSocPct: 45, avgSpeedKmh: 88 },
    });
    expect(calibrationFor([r], 'tesla|m3').factor).toBeCloseTo(18 / 15, 6);
  });

  it('pondera varios viajes por distancia', () => {
    const short = rec({
      vehicleKey: 'k',
      distanceKm: 10,
      predicted: { kwhPer100Km: 10, arrivalSocPct: 80, avgSpeedKmh: 50, calibrationUsed: 1 },
      actual: { kwhPer100Km: 20, arrivalSocPct: 70, avgSpeedKmh: 48 }, // real doble, poca dist
    });
    const long = rec({
      vehicleKey: 'k',
      distanceKm: 200,
      predicted: { kwhPer100Km: 10, arrivalSocPct: 30, avgSpeedKmh: 100, calibrationUsed: 1 },
      actual: { kwhPer100Km: 11, arrivalSocPct: 28, avgSpeedKmh: 98 }, // real +10%, mucha dist
    });
    // predEnergy = 10*10 + 10*200 = 2100; actual = 20*10 + 11*200 = 2400 → 1.1428
    expect(calibrationFor([short, long], 'k').factor).toBeCloseTo(2400 / 2100, 6);
  });

  it('ignora viajes de otros vehículos', () => {
    const a = rec({
      vehicleKey: 'a',
      actual: { kwhPer100Km: 30, arrivalSocPct: 10, avgSpeedKmh: 90 },
    });
    const b = rec({ vehicleKey: 'b' });
    expect(calibrationFor([a, b], 'b')).toEqual({ factor: 1, count: 0 });
  });

  it('acota factores extremos a [0.5, 2]', () => {
    const crazy = rec({
      vehicleKey: 'z',
      predicted: { kwhPer100Km: 10, arrivalSocPct: 50, avgSpeedKmh: 90, calibrationUsed: 1 },
      actual: { kwhPer100Km: 100, arrivalSocPct: 0, avgSpeedKmh: 90 },
    });
    expect(calibrationFor([crazy], 'z').factor).toBe(2);
  });
});
