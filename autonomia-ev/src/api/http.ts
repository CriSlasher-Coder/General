import { STR } from '../i18n/strings';

export class ApiError extends Error {
  constructor(
    public readonly provider: string,
    public readonly status: number | null,
    public readonly messageEs: string,
  ) {
    super(`${provider}: ${messageEs} (HTTP ${status ?? 'red'})`);
    this.name = 'ApiError';
  }
}

export interface FetchJsonOptions {
  timeoutMs?: number;
  method?: 'GET' | 'POST';
  body?: unknown;
  /** Nombre del servicio para mensajes de error. */
  provider: string;
  /** Mensaje en español si el servicio falla. */
  errorEs: string;
}

const RETRY_DELAY_MS = 1500;

/**
 * fetch con timeout (AbortController), un reintento ante error de red o
 * 5xx, y errores tipados con mensaje en español.
 */
export async function fetchJson<T>(url: string, opts: FetchJsonOptions): Promise<T> {
  const { timeoutMs = 15_000, method = 'GET', body, provider, errorEs } = opts;

  const attempt = async (): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        signal: controller.signal,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) throw new ApiError(provider, res.status, errorEs);
      return (await res.json()) as T;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (e instanceof DOMException && e.name === 'AbortError') {
        throw new ApiError(provider, null, STR.errTimeout);
      }
      throw new ApiError(provider, null, errorEs);
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await attempt();
  } catch (e) {
    const retryable =
      e instanceof ApiError && (e.status === null || e.status >= 500 || e.status === 429);
    if (!retryable) throw e;
    await sleep(RETRY_DELAY_MS);
    return attempt();
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
