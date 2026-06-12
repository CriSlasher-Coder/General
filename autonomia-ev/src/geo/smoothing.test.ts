import { describe, expect, it } from 'vitest';
import { gradesFromProfile, smoothElevations } from './smoothing';

// Perfil con muestras cada 100 m.
function distances(n: number, stepM = 100): number[] {
  return Array.from({ length: n }, (_, i) => i * stepM);
}

describe('smoothElevations + gradesFromProfile', () => {
  it('ruido ±8 m sobre terreno plano deja pendientes < 1 %', () => {
    const n = 100;
    const d = distances(n);
    const noisy = Array.from({ length: n }, (_, i) => 500 + (i % 2 === 0 ? 8 : -8));
    const smooth = smoothElevations(d, noisy);
    const grades = gradesFromProfile(d, smooth);
    for (const g of grades) expect(Math.abs(g)).toBeLessThan(0.01);
  });

  it('una rampa del 5 % sobrevive al suavizado (desnivel total ±5 %)', () => {
    const n = 100;
    const d = distances(n);
    const ramp = d.map((x) => x * 0.05);
    const smooth = smoothElevations(d, ramp);
    const totalClimb = smooth[n - 1] - smooth[0];
    const expected = ramp[n - 1] - ramp[0];
    expect(Math.abs(totalClimb - expected) / expected).toBeLessThan(0.05);
    // En el centro de la rampa la pendiente local también se conserva.
    const grades = gradesFromProfile(d, smooth);
    expect(grades[50]).toBeCloseTo(0.05, 3);
  });

  it('acota pendientes absurdas a ±0.12', () => {
    const d = [0, 100, 200];
    const elev = [0, 50, 0]; // 50 % de pendiente
    const grades = gradesFromProfile(d, elev);
    expect(grades[0]).toBe(0.12);
    expect(grades[1]).toBe(-0.12);
  });
});
