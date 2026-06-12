import type { VehicleParams } from '../physics/types';

/**
 * Catálogo de vehículos populares en Chile con especificaciones
 * APROXIMADAS (fuentes públicas; Cd·A y Crr son estimaciones).
 * Todos los valores son editables en la UI; usa el botón
 * "Buscar especificaciones en línea" para verificarlos.
 */

export interface CatalogModel {
  model: string;
  params: VehicleParams;
}

export interface CatalogBrand {
  brand: string;
  models: CatalogModel[];
}

const EV_DEFAULTS = {
  powertrain: 'ev' as const,
  crr: 0.01,
  drivetrainEff: 0.9,
  regenEff: 0.6,
  maxRegenPowerW: 60_000,
};

const PHEV_DEFAULTS = {
  powertrain: 'phev' as const,
  crr: 0.011,
  drivetrainEff: 0.9,
  regenEff: 0.55,
  maxRegenPowerW: 30_000,
  socFloorPct: 25,
  iceEffectiveEff: 0.34,
};

function ev(
  model: string,
  massKg: number,
  cd: number,
  frontalAreaM2: number,
  batteryCapacityKwh: number,
  over: Partial<VehicleParams> = {},
): CatalogModel {
  return {
    model,
    params: { ...EV_DEFAULTS, massKg, cd, frontalAreaM2, batteryCapacityKwh, ...over },
  };
}

function phev(
  model: string,
  massKg: number,
  cd: number,
  frontalAreaM2: number,
  batteryCapacityKwh: number,
  fuelTankL: number,
  over: Partial<VehicleParams> = {},
): CatalogModel {
  return {
    model,
    params: {
      ...PHEV_DEFAULTS,
      massKg,
      cd,
      frontalAreaM2,
      batteryCapacityKwh,
      fuelTankL,
      ...over,
    },
  };
}

export const CATALOG: CatalogBrand[] = [
  {
    brand: 'BYD',
    models: [
      ev('Dolphin', 1506, 0.28, 2.2, 44.9),
      ev('Dolphin Mini (Seagull)', 1239, 0.29, 2.1, 38),
      ev('Yuan Plus (Atto 3)', 1750, 0.29, 2.5, 60.5),
      ev('Seal', 2055, 0.219, 2.3, 82.5, { regenEff: 0.65 }),
      phev('Song Pro DM-i', 1865, 0.31, 2.65, 18.3, 60),
      phev('Song Plus DM-i', 1950, 0.31, 2.7, 18.3, 60),
    ],
  },
  {
    brand: 'Tesla',
    models: [
      ev('Model 3 RWD', 1765, 0.23, 2.22, 57.5, {
        crr: 0.009,
        regenEff: 0.65,
        maxRegenPowerW: 80_000,
      }),
      ev('Model Y RWD', 1910, 0.23, 2.35, 60, {
        crr: 0.009,
        regenEff: 0.65,
        maxRegenPowerW: 80_000,
      }),
    ],
  },
  {
    brand: 'Smart',
    models: [ev('#3', 1810, 0.27, 2.4, 62), ev('#1', 1820, 0.29, 2.45, 62)],
  },
  {
    brand: 'MG',
    models: [ev('MG4', 1655, 0.29, 2.3, 51), ev('ZS EV', 1620, 0.32, 2.5, 50.3)],
  },
  { brand: 'GWM', models: [ev('Ora 03', 1540, 0.29, 2.3, 48)] },
  { brand: 'Chery', models: [ev('Omoda E5', 1710, 0.28, 2.5, 61)] },
  {
    brand: 'Hyundai',
    models: [
      ev('Kona Eléctrico', 1773, 0.27, 2.4, 64.8),
      ev('Ioniq 5', 1985, 0.288, 2.6, 77.4),
    ],
  },
  {
    brand: 'Kia',
    models: [ev('EV6', 2005, 0.28, 2.55, 77.4), ev('Niro EV', 1739, 0.29, 2.45, 64.8)],
  },
  { brand: 'Volvo', models: [ev('EX30', 1830, 0.27, 2.4, 64)] },
  { brand: 'Renault', models: [ev('Kwid E-Tech', 977, 0.3, 2.0, 26.8, { maxRegenPowerW: 30_000 })] },
  { brand: 'Maxus', models: [ev('T90 EV', 2450, 0.4, 3.2, 88.5, { crr: 0.012 })] },
  { brand: 'JAC', models: [ev('E10X', 1170, 0.3, 2.1, 30.2, { maxRegenPowerW: 30_000 })] },
  {
    brand: 'Personalizado',
    models: [ev('EV genérico', 1800, 0.28, 2.4, 60), phev('PHEV genérico', 1900, 0.3, 2.6, 18, 55)],
  },
];

export function findModel(brand: string, model: string): CatalogModel | undefined {
  return CATALOG.find((b) => b.brand === brand)?.models.find((m) => m.model === model);
}

/** URL de búsqueda web para verificar especificaciones del modelo. */
export function specsSearchUrl(brand: string, model: string): string {
  const q = encodeURIComponent(
    `${brand} ${model} especificaciones batería kWh masa cd área frontal`,
  );
  return `https://www.google.com/search?q=${q}`;
}
