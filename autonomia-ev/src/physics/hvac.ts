import type { HvacMode } from './types';

/** Consumo base de electrónica y auxiliares (W), siempre presente. */
export const BASE_AUX_POWER_W = 250;

/**
 * Potencia de climatización + auxiliares (W) según temperatura exterior.
 * En modo `auto`: calefacción crece linealmente de 0 W a 18 °C hasta 4.5 kW
 * a −10 °C; aire acondicionado de 0 W a 24 °C hasta 2 kW a 38 °C.
 */
export function hvacPowerW(tempC: number, mode: HvacMode): number {
  if (mode === 'off') return BASE_AUX_POWER_W;
  let climateW = 0;
  if (tempC < 18) {
    const t = Math.min(1, (18 - tempC) / 28); // 18 °C → 0, −10 °C → 1
    climateW = 4500 * t;
  } else if (tempC > 24) {
    const t = Math.min(1, (tempC - 24) / 14); // 24 °C → 0, 38 °C → 1
    climateW = 2000 * t;
  }
  return BASE_AUX_POWER_W + climateW;
}
