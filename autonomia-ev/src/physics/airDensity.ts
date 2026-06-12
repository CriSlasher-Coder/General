import { celsiusToKelvin } from '../units';
import { ATM_SCALE_HEIGHT_M, P0, R_AIR } from './constants';

/**
 * Densidad del aire (kg/m³) según altitud y temperatura, usando presión
 * barométrica exponencial y la ley de gases ideales.
 * A 0 m y 15 °C entrega ≈ 1.225 kg/m³ (atmósfera estándar).
 */
export function airDensity(altitudeM: number, tempC: number): number {
  const pressurePa = P0 * Math.exp(-altitudeM / ATM_SCALE_HEIGHT_M);
  return pressurePa / (R_AIR * celsiusToKelvin(tempC));
}
