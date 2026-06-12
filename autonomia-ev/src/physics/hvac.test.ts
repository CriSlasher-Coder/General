import { describe, expect, it } from 'vitest';
import { BASE_AUX_POWER_W, hvacPowerW } from './hvac';

describe('hvacPowerW', () => {
  it('modo off: solo consumo base', () => {
    expect(hvacPowerW(-10, 'off')).toBe(BASE_AUX_POWER_W);
    expect(hvacPowerW(35, 'off')).toBe(BASE_AUX_POWER_W);
  });

  it('clima templado en auto: solo base', () => {
    expect(hvacPowerW(20, 'auto')).toBe(BASE_AUX_POWER_W);
  });

  it('calefacción máxima a −10 °C: 4.5 kW + base', () => {
    expect(hvacPowerW(-10, 'auto')).toBeCloseTo(BASE_AUX_POWER_W + 4500, 6);
    expect(hvacPowerW(-25, 'auto')).toBeCloseTo(BASE_AUX_POWER_W + 4500, 6);
  });

  it('A/C máximo a 38 °C: 2 kW + base', () => {
    expect(hvacPowerW(38, 'auto')).toBeCloseTo(BASE_AUX_POWER_W + 2000, 6);
  });

  it('crece monótonamente hacia los extremos', () => {
    expect(hvacPowerW(0, 'auto')).toBeGreaterThan(hvacPowerW(10, 'auto'));
    expect(hvacPowerW(34, 'auto')).toBeGreaterThan(hvacPowerW(28, 'auto'));
  });
});
