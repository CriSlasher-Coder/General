import { describe, expect, it } from 'vitest';
import { airDensity } from './airDensity';

describe('airDensity', () => {
  it('atmósfera estándar: ≈1.225 kg/m³ a 0 m y 15 °C', () => {
    expect(airDensity(0, 15)).toBeCloseTo(1.225, 2);
  });

  it('disminuye con la altitud', () => {
    expect(airDensity(2500, 15)).toBeLessThan(airDensity(0, 15) * 0.8);
    expect(airDensity(2500, 15)).toBeGreaterThan(airDensity(0, 15) * 0.6);
  });

  it('disminuye con la temperatura', () => {
    expect(airDensity(0, 35)).toBeLessThan(airDensity(0, 5));
  });
});
