export type Powertrain = 'ev' | 'phev';

export interface VehicleParams {
  powertrain: Powertrain;
  /** Masa en orden de marcha (kg), sin ocupantes. */
  massKg: number;
  /** Coeficiente de arrastre aerodinámico. */
  cd: number;
  frontalAreaM2: number;
  /** Coeficiente de resistencia a la rodadura. */
  crr: number;
  /** Eficiencia batería→rueda (0..1). */
  drivetrainEff: number;
  /** Eficiencia rueda→batería en regeneración (0..1). */
  regenEff: number;
  /** Potencia máxima de regeneración (W); el exceso se frena por fricción. */
  maxRegenPowerW: number;
  batteryCapacityKwh: number;
  /** PHEV: piso de seguridad de la batería (%); bajo este nivel opera a bencina. */
  socFloorPct?: number;
  /** PHEV: capacidad del estanque (L). */
  fuelTankL?: number;
  /** PHEV: eficiencia efectiva motor bencina + transmisión en modo híbrido (0..1). */
  iceEffectiveEff?: number;
}

export type HvacMode = 'off' | 'auto';

export interface TripOptions {
  initialSocPct: number;
  /** Masa adicional: ocupantes + equipaje (kg). */
  extraLoadKg: number;
  hvac: HvacMode;
  /** Multiplicador de consumo de tracción; default 1.05. */
  realWorldFactor?: number;
  /** PHEV: bencina inicial (L); default estanque lleno. */
  initialFuelL?: number;
  /**
   * Multiplicador uniforme de consumo derivado del historial real del
   * vehículo (consumo real ÷ predicho). 1 = sin ajuste.
   */
  calibrationFactor?: number;
}

/** Un tramo de ruta con condiciones homogéneas. Unidades SI. */
export interface SegmentInput {
  distanceM: number;
  speedMps: number;
  /** Pendiente como tan(θ), con signo (positivo = subida). */
  grade: number;
  /** Rumbo de avance (0 = norte, 90 = este). */
  bearingDeg: number;
  altitudeM: number;
  tempC: number;
  windSpeedMps: number;
  /** Dirección meteorológica: de dónde VIENE el viento (grados). */
  windFromDeg: number;
}

export type DriveMode = 'ev' | 'ice';

export interface SegmentResult {
  distanceM: number;
  durationS: number;
  speedMps: number;
  grade: number;
  altitudeM: number;
  /** Energías en rueda (J), positivas = resistencia que hay que vencer. */
  aeroJ: number;
  rollingJ: number;
  gradeJ: number;
  /** Energía de climatización/auxiliares (J). */
  hvacJ: number;
  /** Variación de energía de batería (J); negativa = se descargó. */
  batteryDeltaJ: number;
  /** Bencina consumida en el tramo (L), solo PHEV. */
  fuelL: number;
  socStartPct: number;
  socEndPct: number;
  mode: DriveMode;
}

export interface EnergyBreakdown {
  aeroJ: number;
  rollingJ: number;
  gradeJ: number;
  hvacJ: number;
  /** Energía recuperada por regeneración (J, positiva). */
  regenJ: number;
}

export interface TripResult {
  segments: SegmentResult[];
  totalDistanceM: number;
  totalDurationS: number;
  /** Energía neta consumida de la batería (J, positiva). */
  batteryUsedJ: number;
  /** Consumo eléctrico medio (kWh/100 km sobre la distancia total). */
  kwhPer100Km: number;
  arrivalSocPct: number;
  arrivalEnergyKwh: number;
  /** false si la batería (EV) o el estanque (PHEV) se agota antes de llegar. */
  feasible: boolean;
  /** Distancia (m) donde se agota la energía, si no es factible. */
  depletedAtM?: number;
  breakdown: EnergyBreakdown;
  /** PHEV: distancia (m) donde la batería tocó el piso por primera vez. */
  evRangeEndM?: number;
  fuelUsedL?: number;
  fuelRemainingL?: number;
  litersPer100Km?: number;
}
