import { describe, expect, it } from 'vitest';
import {
  bearingDeg,
  cumulativeDistanceM,
  downsamplePolyline,
  haversineM,
  type LonLat,
} from './geometry';

// Plaza de Armas de Santiago y Plaza Sotomayor de Valparaíso:
// distancia en línea recta conocida ≈ 100 km.
const SANTIAGO: LonLat = [-70.6506, -33.4378];
const VALPARAISO: LonLat = [-71.6273, -33.0382];

describe('haversineM', () => {
  it('distancia Santiago-Valparaíso ≈ 100 km', () => {
    const d = haversineM(SANTIAGO, VALPARAISO);
    expect(d).toBeGreaterThan(95_000);
    expect(d).toBeLessThan(105_000);
  });

  it('distancia cero entre puntos iguales', () => {
    expect(haversineM(SANTIAGO, SANTIAGO)).toBe(0);
  });

  it('1 grado de latitud ≈ 111 km', () => {
    expect(haversineM([0, 0], [0, 1])).toBeCloseTo(111_195, -3);
  });
});

describe('bearingDeg', () => {
  it('casos cardinales', () => {
    expect(bearingDeg([0, 0], [0, 1])).toBeCloseTo(0, 6); // norte
    expect(bearingDeg([0, 0], [1, 0])).toBeCloseTo(90, 6); // este
    expect(bearingDeg([0, 0], [0, -1])).toBeCloseTo(180, 6); // sur
    expect(bearingDeg([0, 0], [-1, 0])).toBeCloseTo(270, 6); // oeste
  });

  it('Valparaíso queda al noroeste de Santiago', () => {
    const b = bearingDeg(SANTIAGO, VALPARAISO);
    expect(b).toBeGreaterThan(270);
    expect(b).toBeLessThan(330);
  });
});

describe('cumulativeDistanceM', () => {
  it('acumula monótonamente y parte en 0', () => {
    const cum = cumulativeDistanceM([[0, 0], [0, 0.01], [0, 0.02], [0.01, 0.02]]);
    expect(cum[0]).toBe(0);
    for (let i = 1; i < cum.length; i++) expect(cum[i]).toBeGreaterThan(cum[i - 1]);
  });
});

describe('downsamplePolyline', () => {
  // Línea recta de ~22 km hacia el norte con vértices cada ~1.1 km.
  const line: LonLat[] = Array.from({ length: 21 }, (_, i) => [0, i * 0.01]);

  it('conserva extremos y espaciado uniforme', () => {
    const samples = downsamplePolyline(line, 200, 100);
    expect(samples[0].coord).toEqual(line[0]);
    expect(samples[samples.length - 1].coord).toEqual(line[line.length - 1]);
    const total = samples[samples.length - 1].distanceM;
    expect(total).toBeCloseTo(haversineM(line[0], line[line.length - 1]), -1);
    // Paso esperado: max(100, total/200) ≈ total/200 > 100 m aquí.
    const step = samples[1].distanceM - samples[0].distanceM;
    for (let i = 2; i < samples.length - 1; i++) {
      expect(samples[i].distanceM - samples[i - 1].distanceM).toBeCloseTo(step, 6);
    }
  });

  it('respeta maxSamples aproximadamente', () => {
    const samples = downsamplePolyline(line, 50, 10);
    expect(samples.length).toBeLessThanOrEqual(52);
    expect(samples.length).toBeGreaterThanOrEqual(50);
  });

  it('sourceIndex apunta al vértice anterior correcto', () => {
    const samples = downsamplePolyline(line, 20, 100);
    for (const s of samples) {
      expect(s.sourceIndex).toBeGreaterThanOrEqual(0);
      expect(s.sourceIndex).toBeLessThan(line.length - 1);
      // La muestra debe estar a una latitud entre el vértice y el siguiente.
      const [, lat] = s.coord;
      expect(lat).toBeGreaterThanOrEqual(line[s.sourceIndex][1] - 1e-9);
      expect(lat).toBeLessThanOrEqual(line[s.sourceIndex + 1][1] + 1e-9);
    }
  });
});
