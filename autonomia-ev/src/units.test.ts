import { describe, expect, it } from 'vitest';
import {
  celsiusToKelvin,
  degToRad,
  jToKwh,
  kmhToMps,
  kwhToJ,
  mpsToKmh,
  radToDeg,
} from './units';

describe('units', () => {
  it('convierte km/h <-> m/s', () => {
    expect(kmhToMps(36)).toBeCloseTo(10, 10);
    expect(mpsToKmh(kmhToMps(120))).toBeCloseTo(120, 10);
  });

  it('convierte kWh <-> J', () => {
    expect(kwhToJ(1)).toBe(3_600_000);
    expect(jToKwh(kwhToJ(57.5))).toBeCloseTo(57.5, 10);
  });

  it('convierte grados <-> radianes', () => {
    expect(degToRad(180)).toBeCloseTo(Math.PI, 12);
    expect(radToDeg(degToRad(37))).toBeCloseTo(37, 10);
  });

  it('convierte °C a K', () => {
    expect(celsiusToKelvin(15)).toBeCloseTo(288.15, 10);
  });
});
