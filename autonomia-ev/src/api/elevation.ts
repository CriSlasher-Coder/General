import type { LonLat } from '../geo/geometry';
import { STR } from '../i18n/strings';
import { fetchJson, sleep } from './http';

export interface ElevationProvider {
  /** Elevación (m) para cada coordenada, en el mismo orden. */
  getElevations(coords: LonLat[]): Promise<number[]>;
}

const CHUNK_SIZE = 100;

interface OpenTopoResponse {
  results: { elevation: number | null }[];
}

/** api.opentopodata.org — 100 ubicaciones por request, 1 req/s. */
export class OpenTopoDataProvider implements ElevationProvider {
  constructor(
    private readonly dataset = 'srtm30m',
    private readonly baseUrl = 'https://api.opentopodata.org',
    private readonly chunkDelayMs = 1100,
  ) {}

  async getElevations(coords: LonLat[]): Promise<number[]> {
    const out: (number | null)[] = [];
    for (let i = 0; i < coords.length; i += CHUNK_SIZE) {
      if (i > 0) await sleep(this.chunkDelayMs);
      const chunk = coords.slice(i, i + CHUNK_SIZE);
      const locations = chunk.map(([lon, lat]) => `${lat},${lon}`).join('|');
      const data = await fetchJson<OpenTopoResponse>(
        `${this.baseUrl}/v1/${this.dataset}?locations=${locations}`,
        { provider: 'OpenTopoData', errorEs: STR.errElevation },
      );
      out.push(...data.results.map((r) => r.elevation));
    }
    return fillNulls(out);
  }
}

interface OpenElevationResponse {
  results: { elevation: number }[];
}

/** api.open-elevation.com — acepta todas las coordenadas en un solo POST. */
export class OpenElevationProvider implements ElevationProvider {
  constructor(private readonly baseUrl = 'https://api.open-elevation.com') {}

  async getElevations(coords: LonLat[]): Promise<number[]> {
    const data = await fetchJson<OpenElevationResponse>(
      `${this.baseUrl}/api/v1/lookup`,
      {
        provider: 'OpenElevation',
        errorEs: STR.errElevation,
        method: 'POST',
        body: { locations: coords.map(([lon, lat]) => ({ latitude: lat, longitude: lon })) },
      },
    );
    return fillNulls(data.results.map((r) => r.elevation));
  }
}

/** Intenta el provider primario y cae al secundario si falla. */
export class FallbackElevationProvider implements ElevationProvider {
  constructor(
    private readonly primary: ElevationProvider = new OpenTopoDataProvider(),
    private readonly secondary: ElevationProvider = new OpenElevationProvider(),
  ) {}

  async getElevations(coords: LonLat[]): Promise<number[]> {
    try {
      return await this.primary.getElevations(coords);
    } catch {
      return this.secondary.getElevations(coords);
    }
  }
}

/**
 * Rellena nulls (vacíos del DEM, p. ej. sobre agua) interpolando entre
 * vecinos válidos; si todo es null, lanza para activar el fallback.
 */
export function fillNulls(values: (number | null)[]): number[] {
  const firstValid = values.findIndex((v) => v !== null);
  if (firstValid === -1) throw new Error('elevación vacía');
  const out = values.slice();
  let lastValid = firstValid;
  for (let i = 0; i < firstValid; i++) out[i] = values[firstValid];
  for (let i = firstValid + 1; i < out.length; i++) {
    if (out[i] !== null) {
      lastValid = i;
      continue;
    }
    let next = -1;
    for (let j = i + 1; j < out.length; j++) {
      if (out[j] !== null) {
        next = j;
        break;
      }
    }
    if (next === -1) {
      out[i] = out[lastValid];
    } else {
      const t = (i - lastValid) / (next - lastValid);
      out[i] = (out[lastValid] as number) * (1 - t) + (out[next] as number) * t;
    }
  }
  return out as number[];
}
