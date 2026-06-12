import { describe, expect, it } from 'vitest';
import type { SampledPoint } from './geometry';
import { buildSegments, type RouteAnnotations, type WeatherSample } from './segments';

// 3 muestras en línea recta hacia el norte, cada 1000 m, que cubren 4 pares
// de coordenadas originales (índices 0..3).
const samples: SampledPoint[] = [
  { coord: [0, 0], distanceM: 0, sourceIndex: 0 },
  { coord: [0, 0.009], distanceM: 1000, sourceIndex: 1 },
  { coord: [0, 0.018], distanceM: 2000, sourceIndex: 3 },
];

const annotations: RouteAnnotations = {
  distanceM: [500, 500, 500, 500],
  durationS: [25, 25, 50, 50], // primeros pares a 20 m/s, últimos a 10 m/s
  speedMps: [20, 20, 10, 10],
};

describe('buildSegments', () => {
  it('promedia velocidad por rango de índices fuente (dist/tiempo)', () => {
    const segs = buildSegments(samples, null, annotations, null);
    expect(segs).toHaveLength(2);
    expect(segs[0].speedMps).toBeCloseTo(20, 6); // pares 0..1
    // pares 1..3: 1500 m en 125 s = 12 m/s
    expect(segs[1].speedMps).toBeCloseTo(12, 6);
  });

  it('sin elevación: pendiente 0 y altitud 0', () => {
    const segs = buildSegments(samples, null, annotations, null);
    for (const s of segs) {
      expect(s.grade).toBe(0);
      expect(s.altitudeM).toBe(0);
    }
  });

  it('con elevación: pendiente y altitud de punto medio', () => {
    const segs = buildSegments(samples, [100, 150, 150], annotations, null);
    expect(segs[0].grade).toBeCloseTo(0.05, 6);
    expect(segs[0].altitudeM).toBe(125);
    expect(segs[1].grade).toBe(0);
  });

  it('sin clima: 15 °C y calma; con clima: muestra más cercana', () => {
    const calm = buildSegments(samples, null, annotations, null);
    expect(calm[0].tempC).toBe(15);
    expect(calm[0].windSpeedMps).toBe(0);

    const weather: WeatherSample[] = [
      { distanceM: 0, tempC: 30, windSpeedMps: 5, windFromDeg: 0 },
      { distanceM: 2000, tempC: 10, windSpeedMps: 2, windFromDeg: 180 },
    ];
    const segs = buildSegments(samples, null, annotations, weather);
    expect(segs[0].tempC).toBe(30); // punto medio 500 m → muestra de 0 m
    expect(segs[1].tempC).toBe(10); // punto medio 1500 m → muestra de 2000 m
  });

  it('rumbo norte para línea hacia el norte', () => {
    const segs = buildSegments(samples, null, annotations, null);
    expect(segs[0].bearingDeg).toBeCloseTo(0, 3);
  });
});
