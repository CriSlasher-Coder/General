import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LonLat } from '../geo/geometry';
import { fillNulls, OpenElevationProvider, OpenTopoDataProvider } from './elevation';
import { ApiError, fetchJson } from './http';
import { OsrmProvider } from './routing';
import { getWeatherAlongRoute } from './weather';

function mockFetchOnce(body: unknown, status = 200): ReturnType<typeof vi.fn> {
  const fn = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchJson', () => {
  it('parsea JSON correcto', async () => {
    mockFetchOnce({ ok: true });
    const data = await fetchJson<{ ok: boolean }>('https://x.test/', {
      provider: 'X',
      errorEs: 'falló',
    });
    expect(data.ok).toBe(true);
  });

  it('mapea 4xx a ApiError sin reintento', async () => {
    const fn = mockFetchOnce({}, 400);
    await expect(
      fetchJson('https://x.test/', { provider: 'X', errorEs: 'falló' }),
    ).rejects.toThrowError(ApiError);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('reintenta una vez ante 5xx', async () => {
    const fn = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fn);
    const promise = fetchJson<{ ok: boolean }>('https://x.test/', {
      provider: 'X',
      errorEs: 'falló',
    });
    const data = await promise;
    expect(data.ok).toBe(true);
    expect(fn).toHaveBeenCalledTimes(2);
  }, 10_000);
});

describe('OsrmProvider', () => {
  const osrmBody = {
    code: 'Ok',
    routes: [
      {
        distance: 3000,
        duration: 120,
        geometry: { coordinates: [[-70.6, -33.4], [-70.7, -33.4], [-70.8, -33.4]] },
        legs: [
          { annotation: { distance: [1500, 1500], duration: [60, 60], speed: [25, 25] } },
        ],
      },
    ],
  };

  it('parsea geometría y anotaciones', async () => {
    const fn = mockFetchOnce(osrmBody);
    const route = await new OsrmProvider().getRoute([-70.6, -33.4], [-70.8, -33.4]);
    expect(route.coordinates).toHaveLength(3);
    expect(route.annotations.speedMps).toEqual([25, 25]);
    expect(route.totalDistanceM).toBe(3000);
    const url = fn.mock.calls[0][0] as string;
    expect(url).toContain('annotations=distance,duration,speed');
    expect(url).toContain('geometries=geojson');
  });

  it('código NoRoute lanza ApiError', async () => {
    mockFetchOnce({ code: 'NoRoute' });
    await expect(
      new OsrmProvider().getRoute([-70.6, -33.4], [-70.8, -33.4]),
    ).rejects.toThrowError(ApiError);
  });
});

describe('OpenTopoDataProvider', () => {
  it('parte en lotes de 100 y concatena resultados', async () => {
    const fn = vi.fn().mockImplementation((url: string) => {
      const count = (url.match(/\|/g)?.length ?? 0) + 1;
      return Promise.resolve(
        new Response(
          JSON.stringify({ results: Array.from({ length: count }, () => ({ elevation: 7 })) }),
          { status: 200 },
        ),
      );
    });
    vi.stubGlobal('fetch', fn);
    const coords: LonLat[] = Array.from({ length: 150 }, (_, i) => [-70, -33 + i * 0.001]);
    const provider = new OpenTopoDataProvider('srtm30m', 'https://topo.test', 0);
    const elevations = await provider.getElevations(coords);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(elevations).toHaveLength(150);
    expect(elevations.every((e) => e === 7)).toBe(true);
    const firstUrl = fn.mock.calls[0][0] as string;
    expect((firstUrl.match(/\|/g)?.length ?? 0) + 1).toBe(100);
    // Orden lat,lon
    expect(firstUrl).toContain('locations=-33,-70');
  });
});

describe('OpenElevationProvider', () => {
  it('hace POST con todas las ubicaciones', async () => {
    const fn = mockFetchOnce({ results: [{ elevation: 100 }, { elevation: 200 }] });
    const provider = new OpenElevationProvider('https://oe.test');
    const out = await provider.getElevations([[-70, -33], [-71, -33]]);
    expect(out).toEqual([100, 200]);
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://oe.test/api/v1/lookup');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string);
    expect(body.locations[0]).toEqual({ latitude: -33, longitude: -70 });
  });
});

describe('fillNulls', () => {
  it('interpola huecos y extiende extremos', () => {
    expect(fillNulls([null, 10, null, null, 40, null])).toEqual([10, 10, 20, 30, 40, 40]);
  });

  it('lanza si todo es null', () => {
    expect(() => fillNulls([null, null])).toThrow();
  });
});

describe('getWeatherAlongRoute', () => {
  const hourly = (t0: number) => ({
    time: [t0, t0 + 3600, t0 + 7200],
    temperature_2m: [10, 12, 14],
    wind_speed_10m: [3, 4, 5],
    wind_direction_10m: [180, 190, 200],
  });

  it('elige la hora más cercana a salida + ETA (respuesta multi-punto)', async () => {
    const t0 = 1_700_000_000;
    mockFetchOnce([{ hourly: hourly(t0) }, { hourly: hourly(t0) }]);
    const departure = new Date(t0 * 1000);
    const samples = await getWeatherAlongRoute(
      [
        { coord: [-70, -33], distanceM: 0, etaS: 0 },
        { coord: [-71, -33], distanceM: 100_000, etaS: 7000 },
      ],
      departure,
      'https://meteo.test',
    );
    expect(samples[0].tempC).toBe(10); // hora 0
    expect(samples[1].tempC).toBe(14); // 7000 s ≈ 2 h
    expect(samples[1].windSpeedMps).toBe(5);
  });

  it('acepta respuesta de un solo punto (objeto, no array)', async () => {
    const t0 = 1_700_000_000;
    mockFetchOnce({ hourly: hourly(t0) });
    const samples = await getWeatherAlongRoute(
      [{ coord: [-70, -33], distanceM: 0, etaS: 0 }],
      new Date(t0 * 1000),
      'https://meteo.test',
    );
    expect(samples).toHaveLength(1);
    expect(samples[0].windFromDeg).toBe(180);
  });
});
