import type { GeocodeResult } from '../api/nominatim';
import { GeolocationError } from '../api/geolocation';
import type { LonLat } from '../geo/geometry';
import { STR } from '../i18n/strings';

export type Which = 'a' | 'b';

export interface LocationsDeps {
  geocode: (q: string) => Promise<GeocodeResult[]>;
  reverseGeocode: (coord: LonLat) => Promise<string>;
  getCurrentLocation: () => Promise<LonLat>;
  /** Notifica que el usuario fijó un punto (dirección o ubicación actual). */
  onSet: (which: Which, coord: LonLat, label: string) => void;
}

export interface LocationsController {
  /** Refleja un punto fijado desde el mapa: rellena la etiqueta vía reverse. */
  setFromMap(which: Which, coord: LonLat): void;
  getLabel(which: Which): string;
  clear(): void;
}

const PANEL = { a: STR.origin, b: STR.destination };
const PLACEHOLDER = { a: STR.originPlaceholder, b: STR.destinationPlaceholder };

export function renderLocations(
  container: HTMLElement,
  deps: LocationsDeps,
): LocationsController {
  container.innerHTML = `
    <section class="panel-section locations">
      ${field('a')}
      ${field('b')}
      <p class="hint">${STR.mapClickHint}</p>
    </section>
  `;

  let lastQueryAt = 0;
  const timers: Record<Which, ReturnType<typeof setTimeout> | undefined> = { a: undefined, b: undefined };

  const els = (which: Which) => ({
    input: container.querySelector<HTMLInputElement>(`#loc-${which}`)!,
    list: container.querySelector<HTMLUListElement>(`#loc-results-${which}`)!,
    geoBtn: container.querySelector<HTMLButtonElement>(`#loc-geo-${which}`)!,
    status: container.querySelector<HTMLElement>(`#loc-status-${which}`)!,
  });

  const pick = (which: Which, coord: LonLat, label: string): void => {
    const { input, list } = els(which);
    input.value = label;
    list.innerHTML = '';
    deps.onSet(which, coord, label);
  };

  const renderResults = (which: Which, results: GeocodeResult[]): void => {
    const { list } = els(which);
    if (results.length === 0) {
      list.innerHTML = '';
      return;
    }
    list.innerHTML = results
      .map((r, i) => `<li><button type="button" data-i="${i}">${escapeHtml(r.displayName)}</button></li>`)
      .join('');
    list.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = results[Number(btn.dataset.i)];
        pick(which, r.coord, r.displayName);
      });
    });
  };

  const search = async (which: Which): Promise<void> => {
    const { input, list } = els(which);
    const q = input.value.trim();
    if (q.length < 3) {
      list.innerHTML = '';
      return;
    }
    const wait = Math.max(0, 1000 - (Date.now() - lastQueryAt));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastQueryAt = Date.now();
    try {
      renderResults(which, await deps.geocode(q));
    } catch {
      list.innerHTML = `<li class="alert-warn">${STR.errGeocoding}</li>`;
    }
  };

  const useLocation = async (which: Which): Promise<void> => {
    const { status, geoBtn } = els(which);
    status.textContent = STR.locating;
    geoBtn.disabled = true;
    try {
      const coord = await deps.getCurrentLocation();
      let label = `${coord[1].toFixed(5)}, ${coord[0].toFixed(5)}`;
      try {
        label = await deps.reverseGeocode(coord);
      } catch {
        // Sin dirección: se queda con las coordenadas.
      }
      pick(which, coord, label);
      status.textContent = '';
    } catch (e) {
      status.textContent = e instanceof GeolocationError ? e.messageEs : STR.errGeocoding;
    } finally {
      geoBtn.disabled = false;
    }
  };

  (['a', 'b'] as Which[]).forEach((which) => {
    const { input, geoBtn } = els(which);
    input.addEventListener('input', () => {
      clearTimeout(timers[which]);
      timers[which] = setTimeout(() => void search(which), 1100);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(timers[which]);
        void search(which);
      }
    });
    geoBtn.addEventListener('click', () => void useLocation(which));
  });

  return {
    setFromMap(which, coord) {
      const { input, status } = els(which);
      input.value = `${coord[1].toFixed(5)}, ${coord[0].toFixed(5)}`;
      deps
        .reverseGeocode(coord)
        .then((label) => {
          // Solo sobrescribe si el usuario no cambió el campo entretanto.
          if (input.value.startsWith(coord[1].toFixed(5))) input.value = label;
        })
        .catch(() => {});
      status.textContent = '';
    },
    getLabel(which) {
      return els(which).input.value.trim();
    },
    clear() {
      (['a', 'b'] as Which[]).forEach((which) => {
        const { input, list, status } = els(which);
        input.value = '';
        list.innerHTML = '';
        status.textContent = '';
      });
    },
  };
}

function field(which: Which): string {
  return `
    <div class="loc-field loc-${which}">
      <div class="loc-row">
        <span class="loc-dot loc-dot-${which}"></span>
        <input type="search" id="loc-${which}" placeholder="${PLACEHOLDER[which]}" autocomplete="off" aria-label="${PANEL[which]}" />
        <button type="button" id="loc-geo-${which}" class="loc-geo" title="${STR.useMyLocation}" aria-label="${STR.useMyLocation}">📍</button>
      </div>
      <ul id="loc-results-${which}" class="geo-results"></ul>
      <p class="hint loc-status" id="loc-status-${which}"></p>
    </div>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
