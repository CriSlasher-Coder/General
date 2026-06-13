import { degToRad, jToKwh, kwhToJ } from '../units';
import { airDensity } from './airDensity';
import {
  DEFAULT_REAL_WORLD_FACTOR,
  G,
  GASOLINE_KWH_PER_L,
  PHEV_SOC_HYSTERESIS_PCT,
} from './constants';
import { hvacPowerW } from './hvac';
import type {
  DriveMode,
  EnergyBreakdown,
  SegmentInput,
  SegmentResult,
  TripOptions,
  TripResult,
  VehicleParams,
} from './types';

/** Derate por frío: la batería rinde menos bajo 15 °C (cap +35 %). */
export function coldDerate(tempC: number): number {
  return Math.min(1.35, 1 + 0.012 * Math.max(0, 15 - tempC));
}

/**
 * Componente de viento en contra (m/s, positivo = en contra).
 * `windFromDeg` usa convención meteorológica: de dónde VIENE el viento.
 * Si el rumbo coincide con windFromDeg, el viento viene de frente.
 */
export function headwindMps(
  bearingDeg: number,
  windSpeedMps: number,
  windFromDeg: number,
): number {
  return windSpeedMps * Math.cos(degToRad(bearingDeg - windFromDeg));
}

interface PartPhysics {
  durationS: number;
  fAeroN: number;
  fRollN: number;
  fGradeN: number;
  wheelPowerW: number;
  hvacW: number;
  derate: number;
}

function partPhysics(
  seg: SegmentInput,
  vehicle: VehicleParams,
  options: TripOptions,
  massKg: number,
): PartPhysics {
  const theta = Math.atan(seg.grade);
  const rho = airDensity(seg.altitudeM, seg.tempC);
  const vW = headwindMps(seg.bearingDeg, seg.windSpeedMps, seg.windFromDeg);
  const vRel = seg.speedMps + vW;
  const fAeroN = 0.5 * rho * vehicle.cd * vehicle.frontalAreaM2 * vRel * Math.abs(vRel);
  const fRollN = vehicle.crr * massKg * G * Math.cos(theta);
  const fGradeN = massKg * G * Math.sin(theta);
  return {
    durationS: seg.distanceM / seg.speedMps,
    fAeroN,
    fRollN,
    fGradeN,
    wheelPowerW: (fAeroN + fRollN + fGradeN) * seg.speedMps,
    hvacW: hvacPowerW(seg.tempC, options.hvac),
    derate: coldDerate(seg.tempC),
  };
}

/**
 * Simula el viaje tramo a tramo manteniendo el estado de la batería (y del
 * estanque en PHEV). Modelo de crucero estacionario: las aceleraciones no se
 * modelan y quedan cubiertas por `realWorldFactor`.
 *
 * PHEV: opera como EV hasta el piso de seguridad de la batería; bajo el piso
 * la tracción sale de la bencina. La regeneración en bajadas puede recargar
 * la batería sobre el piso y, con histéresis, devolver el auto a modo EV.
 * Si la transición ocurre dentro de un tramo, el tramo se divide en dos
 * resultados (parte EV y parte bencina).
 */
export function simulateTrip(
  vehicle: VehicleParams,
  options: TripOptions,
  segments: SegmentInput[],
): TripResult {
  const rwf = options.realWorldFactor ?? DEFAULT_REAL_WORLD_FACTOR;
  // Calibración por historial: multiplicador uniforme sobre el consumo
  // (batería y bencina) que corrige sistemáticamente la predicción contra
  // los resultados reales registrados. 1 = sin ajuste.
  const cal = options.calibrationFactor ?? 1;
  const isPhev = vehicle.powertrain === 'phev';
  const capJ = kwhToJ(vehicle.batteryCapacityKwh);
  const floorJ = isPhev ? (capJ * (vehicle.socFloorPct ?? 25)) / 100 : 0;
  const hysteresisJ = (capJ * PHEV_SOC_HYSTERESIS_PCT) / 100;
  const iceEff = vehicle.iceEffectiveEff ?? 0.32;
  const fuelJPerL = kwhToJ(GASOLINE_KWH_PER_L);
  const massKg = vehicle.massKg + options.extraLoadKg;

  const initialBattJ = (capJ * options.initialSocPct) / 100;
  let battJ = initialBattJ;
  let fuelL = isPhev ? (options.initialFuelL ?? vehicle.fuelTankL ?? 0) : 0;
  const initialFuelL = fuelL;
  let mode: DriveMode = isPhev && battJ <= floorJ ? 'ice' : 'ev';

  let distanceM = 0;
  let durationS = 0;
  let depletedAtM: number | undefined;
  let evRangeEndM: number | undefined = mode === 'ice' ? 0 : undefined;
  const breakdown: EnergyBreakdown = { aeroJ: 0, rollingJ: 0, gradeJ: 0, hvacJ: 0, regenJ: 0 };
  const results: SegmentResult[] = [];

  const emit = (
    seg: SegmentInput,
    phys: PartPhysics,
    fraction: number,
    partMode: DriveMode,
    battDeltaJ: number,
    partFuelL: number,
    hvacJ: number,
    socStartPct: number,
  ): void => {
    const d = seg.distanceM * fraction;
    const t = phys.durationS * fraction;
    results.push({
      distanceM: d,
      durationS: t,
      speedMps: seg.speedMps,
      grade: seg.grade,
      altitudeM: seg.altitudeM,
      aeroJ: phys.fAeroN * d,
      rollingJ: phys.fRollN * d,
      gradeJ: phys.fGradeN * d,
      hvacJ,
      batteryDeltaJ: battDeltaJ,
      fuelL: partFuelL,
      socStartPct,
      socEndPct: (battJ / capJ) * 100,
      mode: partMode,
    });
    breakdown.aeroJ += phys.fAeroN * d;
    breakdown.rollingJ += phys.fRollN * d;
    breakdown.gradeJ += phys.fGradeN * d;
    breakdown.hvacJ += hvacJ;
    if (battDeltaJ > 0) breakdown.regenJ += battDeltaJ;
    distanceM += d;
    durationS += t;
  };

  for (const seg of segments) {
    if (seg.distanceM <= 0 || seg.speedMps <= 0) continue;
    const phys = partPhysics(seg, vehicle, options, massKg);
    let remaining = 1;

    while (remaining > 1e-9) {
      const socStartPct = (battJ / capJ) * 100;

      if (mode === 'ev') {
        // Potencia de batería (W, positiva = descarga).
        const tractionW =
          phys.wheelPowerW > 0
            ? (phys.wheelPowerW / vehicle.drivetrainEff) * rwf * phys.derate
            : -Math.min(-phys.wheelPowerW, vehicle.maxRegenPowerW) * vehicle.regenEff;
        const battW = (tractionW + phys.hvacW) * cal;
        const tPart = phys.durationS * remaining;
        let fraction = remaining;

        if (isPhev && battW > 0 && battJ - battW * tPart < floorJ) {
          // La batería toca el piso dentro del tramo: dividir.
          fraction = remaining * ((battJ - floorJ) / (battW * tPart));
          const tUsed = phys.durationS * fraction;
          battJ = floorJ;
          evRangeEndM = distanceM + seg.distanceM * fraction;
          emit(seg, phys, fraction, 'ev', -battW * tUsed, 0, phys.hvacW * tUsed, socStartPct);
          mode = 'ice';
          remaining -= fraction;
          continue;
        }

        if (!isPhev && battW > 0 && battJ > 0 && battJ - battW * tPart < 0) {
          // EV puro agotado: registrar el punto y seguir (SoC negativo = déficit).
          depletedAtM = distanceM + seg.distanceM * remaining * (battJ / (battW * tPart));
        }
        battJ = Math.min(capJ, battJ - battW * tPart);
        emit(seg, phys, fraction, 'ev', -battW * tPart, 0, phys.hvacW * tPart, socStartPct);
        remaining = 0;
      } else {
        // Modo bencina (solo PHEV): tracción desde el combustible.
        const tPart = phys.durationS * remaining;
        let fuelPowerW = 0; // potencia química (W)
        let battDeltaJ = 0;
        if (phys.wheelPowerW > 0) {
          fuelPowerW = (phys.wheelPowerW * rwf) / iceEff;
        } else {
          const regenW =
            Math.min(-phys.wheelPowerW, vehicle.maxRegenPowerW) * vehicle.regenEff;
          battDeltaJ = regenW * tPart;
        }
        // Climatización: de la batería si hay margen sobre el piso, si no, bencina.
        let hvacBattJ = 0;
        if (battJ > floorJ) {
          hvacBattJ = Math.min(phys.hvacW * tPart, battJ - floorJ);
        }
        fuelPowerW += (phys.hvacW * tPart - hvacBattJ) / iceEff / tPart;
        fuelPowerW *= cal;

        const partFuelL = (fuelPowerW * tPart) / fuelJPerL;
        if (fuelL > 0 && fuelL - partFuelL < 0 && depletedAtM === undefined) {
          depletedAtM = distanceM + seg.distanceM * remaining * (fuelL / partFuelL);
        }
        fuelL -= partFuelL;
        battJ = Math.min(capJ, battJ + battDeltaJ - hvacBattJ);
        emit(
          seg,
          phys,
          remaining,
          'ice',
          battDeltaJ - hvacBattJ,
          partFuelL,
          phys.hvacW * tPart,
          socStartPct,
        );
        if (battJ > floorJ + hysteresisJ) mode = 'ev';
        remaining = 0;
      }
    }
  }

  const batteryUsedJ = initialBattJ - battJ;
  const fuelUsedL = initialFuelL - fuelL;
  const result: TripResult = {
    segments: results,
    totalDistanceM: distanceM,
    totalDurationS: durationS,
    batteryUsedJ,
    kwhPer100Km: distanceM > 0 ? jToKwh(batteryUsedJ) / (distanceM / 100_000) : 0,
    arrivalSocPct: (battJ / capJ) * 100,
    arrivalEnergyKwh: jToKwh(battJ),
    feasible: depletedAtM === undefined,
    depletedAtM,
    breakdown,
  };
  if (isPhev) {
    result.evRangeEndM = evRangeEndM;
    result.fuelUsedL = fuelUsedL;
    result.fuelRemainingL = fuelL;
    result.litersPer100Km = distanceM > 0 ? fuelUsedL / (distanceM / 100_000) : 0;
  }
  return result;
}
