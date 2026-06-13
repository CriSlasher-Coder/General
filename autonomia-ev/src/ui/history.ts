import { STR } from '../i18n/strings';
import type { ActualResult, CalibrationInfo, TripRecord } from '../trips/history';

export interface HistoryHandlers {
  onSaveActual: (id: string, actual: ActualResult) => void;
  onDelete: (id: string) => void;
  /** Comprime una foto a data URL; rechaza si falla. */
  processPhoto: (file: File) => Promise<string>;
}

export function renderHistory(
  container: HTMLElement,
  records: TripRecord[],
  calibration: CalibrationInfo,
  handlers: HistoryHandlers,
): void {
  const chip =
    calibration.count > 0
      ? `<p class="calibration-chip">${STR.calibrationChip(calibration.factor.toFixed(2), calibration.count)}</p>`
      : '';

  const body =
    records.length === 0
      ? `<p class="hint">${STR.historyEmpty}</p>`
      : records.map(rowHtml).join('');

  container.innerHTML = `
    <section class="panel-section">
      <h2>${STR.historyTitle}</h2>
      ${chip}
      <div class="history-list">${body}</div>
    </section>
  `;

  // Estado temporal de la foto por registro pendiente.
  const photos = new Map<string, string>();

  records.forEach((r) => {
    if (r.actual) {
      const del = container.querySelector<HTMLButtonElement>(`[data-del="${r.id}"]`);
      del?.addEventListener('click', () => handlers.onDelete(r.id));
      return;
    }
    const root = container.querySelector<HTMLElement>(`[data-trip="${r.id}"]`)!;
    const fileInput = root.querySelector<HTMLInputElement>('input[type=file]')!;
    const photoStatus = root.querySelector<HTMLElement>('.photo-status')!;
    const saveBtn = root.querySelector<HTMLButtonElement>('.save-actual')!;
    const num = (cls: string): number =>
      parseFloat(root.querySelector<HTMLInputElement>(`.${cls}`)!.value) || 0;

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      photoStatus.textContent = STR.processingPhoto;
      try {
        const dataUrl = await handlers.processPhoto(file);
        photos.set(r.id, dataUrl);
        photoStatus.innerHTML = `${STR.photoAttached} <img class="photo-thumb" src="${dataUrl}" alt="tablero" />`;
      } catch {
        photoStatus.textContent = STR.errPhoto;
      }
    });

    saveBtn.addEventListener('click', () => {
      const actual: ActualResult = {
        kwhPer100Km: num('act-kwh'),
        arrivalSocPct: num('act-soc'),
        avgSpeedKmh: num('act-speed'),
      };
      const photo = photos.get(r.id);
      if (photo) actual.photoDataUrl = photo;
      handlers.onSaveActual(r.id, actual);
    });

    container
      .querySelector<HTMLButtonElement>(`[data-del="${r.id}"]`)
      ?.addEventListener('click', () => handlers.onDelete(r.id));
  });
}

function rowHtml(r: TripRecord): string {
  const date = new Date(r.createdAt).toLocaleDateString('es-CL', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
  const route = `${shorten(r.origin.label)} → ${shorten(r.destination.label)}`;
  const predicted = `${r.predicted.kwhPer100Km.toFixed(1)} kWh/100 · ${r.predicted.arrivalSocPct.toFixed(0)} % · ${r.predicted.avgSpeedKmh.toFixed(0)} km/h`;

  const actualBlock = r.actual
    ? `<div class="trip-actual"><span class="trip-tag">${STR.colActual}</span>
         ${r.actual.kwhPer100Km.toFixed(1)} kWh/100 · ${r.actual.arrivalSocPct.toFixed(0)} % · ${r.actual.avgSpeedKmh.toFixed(0)} km/h
         ${r.actual.photoDataUrl ? `<img class="photo-thumb" src="${r.actual.photoDataUrl}" alt="tablero" />` : ''}
       </div>`
    : formHtml();

  return `
    <div class="trip-row" data-trip="${r.id}">
      <div class="trip-head">
        <span class="trip-route" title="${escapeHtml(r.origin.label)} → ${escapeHtml(r.destination.label)}">${escapeHtml(route)}</span>
        <button type="button" class="link-btn trip-del" data-del="${r.id}">${STR.deleteTrip}</button>
      </div>
      <div class="trip-meta">${date} · ${r.distanceKm.toFixed(0)} km · ${escapeHtml(r.vehicleLabel)}</div>
      <div class="trip-predicted"><span class="trip-tag">${STR.colPredicted}</span> ${predicted}</div>
      ${actualBlock}
    </div>`;
}

function formHtml(): string {
  return `
    <details class="actual-form">
      <summary>${STR.addResult}</summary>
      <p class="hint">${STR.recordActualHint}</p>
      <label class="field"><span>${STR.realConsumption}</span><input type="number" class="act-kwh" step="0.1" inputmode="decimal" /></label>
      <label class="field"><span>${STR.realArrivalSoc}</span><input type="number" class="act-soc" step="1" inputmode="numeric" /></label>
      <label class="field"><span>${STR.realAvgSpeed}</span><input type="number" class="act-speed" step="1" inputmode="numeric" /></label>
      <label class="photo-label">${STR.attachPhoto}
        <input type="file" accept="image/*" capture="environment" hidden />
      </label>
      <p class="hint photo-status"></p>
      <button type="button" class="primary save-actual">${STR.saveActual}</button>
    </details>`;
}

function shorten(label: string): string {
  const first = label.split(',')[0];
  return first.length > 24 ? `${first.slice(0, 23)}…` : first;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
