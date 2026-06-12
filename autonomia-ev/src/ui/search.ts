import { geocode, type GeocodeResult } from '../api/nominatim';
import type { LonLat } from '../geo/geometry';
import { STR } from '../i18n/strings';

/**
 * Caja de búsqueda de direcciones (Nominatim). Solo busca al presionar
 * Enter o tras una pausa de tipeo, con mínimo 1 s entre consultas
 * (política de uso de Nominatim).
 */
export function renderSearch(
  container: HTMLElement,
  onPick: (which: 'a' | 'b', coord: LonLat) => void,
): void {
  container.innerHTML = `
    <section class="panel-section">
      <input type="search" id="geo-q" placeholder="Buscar dirección o lugar…" autocomplete="off" />
      <ul id="geo-results" class="geo-results"></ul>
    </section>
  `;
  const input = container.querySelector<HTMLInputElement>('#geo-q')!;
  const list = container.querySelector<HTMLUListElement>('#geo-results')!;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastQueryAt = 0;

  const renderList = (results: GeocodeResult[]): void => {
    list.innerHTML = results
      .map(
        (r, i) => `
        <li>
          <span class="geo-name">${r.displayName}</span>
          <span class="geo-actions">
            <button type="button" data-i="${i}" data-w="a">Origen</button>
            <button type="button" data-i="${i}" data-w="b">Destino</button>
          </span>
        </li>`,
      )
      .join('');
    list.querySelectorAll<HTMLButtonElement>('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const r = results[Number(btn.dataset.i)];
        onPick(btn.dataset.w as 'a' | 'b', r.coord);
        list.innerHTML = '';
        input.value = '';
      });
    });
  };

  const search = async (): Promise<void> => {
    const q = input.value.trim();
    if (q.length < 3) return;
    const wait = Math.max(0, 1000 - (Date.now() - lastQueryAt));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastQueryAt = Date.now();
    try {
      renderList(await geocode(q));
    } catch {
      list.innerHTML = `<li class="alert-warn">${STR.errGeocoding}</li>`;
    }
  };

  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(search, 1200);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(timer);
      void search();
    }
  });
}
