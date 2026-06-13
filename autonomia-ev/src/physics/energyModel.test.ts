import { describe, expect, it } from 'vitest';
import { jToKwh, kwhToJ } from '../units';
import { airDensity } from './airDensity';
import { G, GASOLINE_KWH_PER_L } from './constants';
import { coldDerate, headwindMps, simulateTrip } from './energyModel';
import { BASE_AUX_POWER_W } from './hvac';
import type { SegmentInput, TripOptions, VehicleParams } from './types';

const EV: VehicleParams = {
  powertrain: 'ev',
  massKg: 1800,
  cd: 0.23,
  frontalAreaM2: 2.2,
  crr: 0.009,
  drivetrainEff: 0.9,
  regenEff: 0.65,
  maxRegenPowerW: 60_000,
  batteryCapacityKwh: 60,
};

const PHEV: VehicleParams = {
  powertrain: 'phev',
  massKg: 1900,
  cd: 0.32,
  frontalAreaM2: 2.6,
  crr: 0.01,
  drivetrainEff: 0.9,
  regenEff: 0.6,
  maxRegenPowerW: 40_000,
  batteryCapacityKwh: 18.3,
  socFloorPct: 25,
  fuelTankL: 60,
  iceEffectiveEff: 0.32,
};

const OPTS: TripOptions = {
  initialSocPct: 90,
  extraLoadKg: 75,
  hvac: 'off',
  realWorldFactor: 1,
};

function segment(over: Partial<SegmentInput> = {}): SegmentInput {
  return {
    distanceM: 1000,
    speedMps: 25,
    grade: 0,
    bearingDeg: 0,
    altitudeM: 0,
    tempC: 20,
    windSpeedMps: 0,
    windFromDeg: 0,
    ...over,
  };
}

function repeat(seg: SegmentInput, n: number): SegmentInput[] {
  return Array.from({ length: n }, () => ({ ...seg }));
}

describe('headwindMps (convención de signo)', () => {
  it('viento que viene del rumbo de avance es en contra (positivo)', () => {
    expect(headwindMps(0, 10, 0)).toBeCloseTo(10, 9);
    expect(headwindMps(90, 10, 90)).toBeCloseTo(10, 9);
  });

  it('viento que viene de atrás es a favor (negativo)', () => {
    expect(headwindMps(0, 10, 180)).toBeCloseTo(-10, 9);
  });

  it('viento cruzado no aporta componente', () => {
    expect(headwindMps(0, 10, 90)).toBeCloseTo(0, 9);
  });
});

describe('coldDerate', () => {
  it('sin derate a 15 °C o más', () => {
    expect(coldDerate(15)).toBe(1);
    expect(coldDerate(30)).toBe(1);
  });
  it('+12 % a 5 °C, cap 1.35', () => {
    expect(coldDerate(5)).toBeCloseTo(1.12, 9);
    expect(coldDerate(-40)).toBe(1.35);
  });
});

describe('simulateTrip — EV', () => {
  it('ruta plana coincide con la fórmula cerrada (±0.1 %)', () => {
    const v = 25;
    const distM = 100_000;
    const res = simulateTrip(EV, OPTS, repeat(segment(), 100));
    const m = EV.massKg + OPTS.extraLoadKg;
    const rho = airDensity(0, 20);
    const fN = EV.crr * m * G + 0.5 * rho * EV.cd * EV.frontalAreaM2 * v * v;
    const tS = distM / v;
    const expectedJ = (fN * distM) / EV.drivetrainEff + BASE_AUX_POWER_W * tS;
    expect(res.batteryUsedJ).toBeCloseTo(expectedJ, -Math.log10(expectedJ * 0.001));
    expect(Math.abs(res.batteryUsedJ - expectedJ) / expectedJ).toBeLessThan(0.001);
    expect(res.feasible).toBe(true);
    expect(res.arrivalSocPct).toBeCloseTo(90 - (jToKwh(expectedJ) / 60) * 100, 1);
  });

  it('subida al 5 % cuesta lo del plano más m·g·sinθ·d/η', () => {
    const grade = 0.05;
    const theta = Math.atan(grade);
    const distM = 10_000;
    const flat = simulateTrip(EV, OPTS, repeat(segment(), 10));
    const climb = simulateTrip(EV, OPTS, repeat(segment({ grade }), 10));
    const m = EV.massKg + OPTS.extraLoadKg;
    const gradeJ = (m * G * Math.sin(theta) * distM) / EV.drivetrainEff;
    // La rodadura baja levemente con cosθ; tolerancia 0.5 %.
    const diff = climb.batteryUsedJ - flat.batteryUsedJ;
    expect(Math.abs(diff - gradeJ) / gradeJ).toBeLessThan(0.005);
  });

  it('bajada fuerte regenera y respeta el límite de potencia', () => {
    const capped: VehicleParams = { ...EV, maxRegenPowerW: 5_000 };
    const seg = segment({ grade: -0.08 });
    const res = simulateTrip(capped, OPTS, [seg]);
    const tS = seg.distanceM / seg.speedMps;
    // Con −8 % la potencia en rueda es muy negativa; el cap manda.
    const expectedGainJ = 5_000 * capped.regenEff * tS - BASE_AUX_POWER_W * tS;
    expect(-res.batteryUsedJ).toBeCloseTo(expectedGainJ, -2);
    expect(res.arrivalSocPct).toBeGreaterThan(90);
  });

  it('el factor de calibración escala el consumo uniformemente', () => {
    const base = simulateTrip(EV, OPTS, repeat(segment(), 50));
    const calibrated = simulateTrip(
      EV,
      { ...OPTS, calibrationFactor: 1.15 },
      repeat(segment(), 50),
    );
    expect(calibrated.batteryUsedJ).toBeCloseTo(base.batteryUsedJ * 1.15, 0);
    expect(calibrated.kwhPer100Km).toBeCloseTo(base.kwhPer100Km * 1.15, 6);
  });

  it('ida y vuelta con viento cuesta más que sin viento (no linealidad en v²)', () => {
    const out = segment({ bearingDeg: 0, windSpeedMps: 8, windFromDeg: 0 });
    const back = segment({ bearingDeg: 180, windSpeedMps: 8, windFromDeg: 0 });
    const withWind = simulateTrip(EV, OPTS, [out, back]);
    const calm = simulateTrip(EV, OPTS, [segment(), segment()]);
    expect(withWind.batteryUsedJ).toBeGreaterThan(calm.batteryUsedJ);
  });

  it('frío: derate de tracción y calefacción aumentan el consumo', () => {
    const mild = simulateTrip(EV, { ...OPTS, hvac: 'auto' }, repeat(segment(), 10));
    const cold = simulateTrip(
      EV,
      { ...OPTS, hvac: 'auto' },
      repeat(segment({ tempC: -5 }), 10),
    );
    // Tracción × ~1.24 y calefacción ~3.46 kW extra.
    expect(cold.batteryUsedJ).toBeGreaterThan(mild.batteryUsedJ * 1.2);
    expect(cold.breakdown.hvacJ).toBeGreaterThan(mild.breakdown.hvacJ * 5);
  });

  it('el SoC no supera 100 % en bajada larga', () => {
    const res = simulateTrip(
      EV,
      { ...OPTS, initialSocPct: 99 },
      repeat(segment({ grade: -0.08 }), 50),
    );
    expect(res.arrivalSocPct).toBeLessThanOrEqual(100);
  });

  it('viaje infactible reporta el km de agotamiento', () => {
    const small: VehicleParams = { ...EV, batteryCapacityKwh: 10 };
    const res = simulateTrip(small, OPTS, repeat(segment(), 200)); // 200 km
    expect(res.feasible).toBe(false);
    expect(res.depletedAtM).toBeDefined();
    // 9 kWh disponibles a ~113 Wh/km → agota cerca del km 80.
    expect(res.depletedAtM!).toBeGreaterThan(70_000);
    expect(res.depletedAtM!).toBeLessThan(90_000);
    expect(res.arrivalSocPct).toBeLessThan(0);
  });

  it('consumo medio kWh/100 km coherente', () => {
    const res = simulateTrip(EV, OPTS, repeat(segment(), 100));
    expect(res.kwhPer100Km).toBeCloseTo(jToKwh(res.batteryUsedJ), 6);
  });
});

describe('simulateTrip — PHEV', () => {
  it('viaje corto sin tocar el piso se comporta como EV (sin bencina)', () => {
    const res = simulateTrip(PHEV, OPTS, repeat(segment(), 10));
    expect(res.fuelUsedL).toBeCloseTo(0, 9);
    expect(res.evRangeEndM).toBeUndefined();
    expect(res.segments.every((s) => s.mode === 'ev')).toBe(true);
    expect(res.arrivalSocPct).toBeLessThan(90);
    expect(res.arrivalSocPct).toBeGreaterThan(25);
  });

  it('viaje largo: transición a bencina en el km esperado y litros coherentes', () => {
    const res = simulateTrip(PHEV, OPTS, repeat(segment(), 150)); // 150 km
    expect(res.evRangeEndM).toBeDefined();

    // Energía útil sobre el piso: (90−25) % de 18.3 kWh.
    const usableJ = kwhToJ(PHEV.batteryCapacityKwh * 0.65);
    const v = 25;
    const m = PHEV.massKg + OPTS.extraLoadKg;
    const rho = airDensity(0, 20);
    const fN = PHEV.crr * m * G + 0.5 * rho * PHEV.cd * PHEV.frontalAreaM2 * v * v;
    const battWPerM = fN / PHEV.drivetrainEff + BASE_AUX_POWER_W / v;
    const expectedEvEndM = usableJ / battWPerM;
    expect(res.evRangeEndM!).toBeCloseTo(expectedEvEndM, -3);

    // El resto del viaje consume bencina según eficiencia del motor.
    const iceDistM = 150_000 - expectedEvEndM;
    const tIce = iceDistM / v;
    const fuelJ = (fN * iceDistM + BASE_AUX_POWER_W * tIce) / PHEV.iceEffectiveEff!;
    const expectedL = fuelJ / kwhToJ(GASOLINE_KWH_PER_L);
    expect(res.fuelUsedL!).toBeCloseTo(expectedL, 1);
    expect(res.fuelRemainingL!).toBeCloseTo(60 - expectedL, 1);

    // El SoC de llegada queda en el piso.
    expect(res.arrivalSocPct).toBeCloseTo(25, 1);
    expect(res.feasible).toBe(true);
    expect(res.segments.some((s) => s.mode === 'ice')).toBe(true);
  });

  it('regen bajo el piso recarga y la histéresis devuelve a modo EV', () => {
    const opts: TripOptions = { ...OPTS, initialSocPct: 25 };
    const segments = [
      ...repeat(segment({ grade: -0.08 }), 10), // bajada larga: regen sobre el piso
      segment(), // plano: debería partir en modo EV otra vez
    ];
    const res = simulateTrip(PHEV, opts, segments);
    const last = res.segments[res.segments.length - 1];
    expect(last.mode).toBe('ev');
    expect(res.arrivalSocPct).toBeGreaterThan(25);
  });

  it('estanque insuficiente: infactible con km de agotamiento', () => {
    const dry: VehicleParams = { ...PHEV, fuelTankL: 2 };
    const res = simulateTrip(dry, OPTS, repeat(segment(), 200));
    expect(res.feasible).toBe(false);
    expect(res.depletedAtM).toBeDefined();
    expect(res.fuelRemainingL!).toBeLessThan(0);
  });

  it('arranque bajo el piso parte directamente a bencina', () => {
    const res = simulateTrip(PHEV, { ...OPTS, initialSocPct: 20 }, repeat(segment(), 5));
    expect(res.segments[0].mode).toBe('ice');
    expect(res.evRangeEndM).toBe(0);
    expect(res.fuelUsedL!).toBeGreaterThan(0);
  });
});
