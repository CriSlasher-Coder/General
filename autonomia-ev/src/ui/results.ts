import { STR } from '../i18n/strings';
import type { TripResult, VehicleParams } from '../physics/types';
import { jToKwh } from '../units';

function fmtKm(m: number): string {
  return `${(m / 1000).toFixed(1)} km`;
}

function fmtDuration(s: number): string {
  const h = Math.floor(s / 3600);
  const min = Math.round((s % 3600) / 60);
  return h > 0 ? `${h} h ${min} min` : `${min} min`;
}

function fmtKwh(j: number): string {
  return `${jToKwh(j).toFixed(1)} kWh`;
}

function stat(label: string, value: string, cls = ''): string {
  return `<div class="stat ${cls}"><span class="stat-label">${label}</span><span class="stat-value">${value}</span></div>`;
}

function bar(label: string, j: number, maxJ: number, color: string): string {
  const pct = maxJ > 0 ? Math.min(100, (Math.abs(j) / maxJ) * 100) : 0;
  return `
    <div class="bar-row">
      <span class="bar-label">${label}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${color}"></div></div>
      <span class="bar-value">${fmtKwh(Math.abs(j))}</span>
    </div>`;
}

export function renderResults(
  container: HTMLElement,
  trip: TripResult,
  vehicle: VehicleParams,
  warnings: string[],
): void {
  const isPhev = vehicle.powertrain === 'phev';
  const alerts: string[] = [...warnings];

  if (!trip.feasible && trip.depletedAtM !== undefined) {
    const km = (trip.depletedAtM / 1000).toFixed(1);
    alerts.push(isPhev ? STR.warnNotFeasiblePhev(km) : STR.warnNotFeasibleEv(km));
  } else if (!isPhev && trip.arrivalSocPct < 10) {
    alerts.push(STR.warnLowSoc);
  }

  const socClass = !trip.feasible
    ? 'danger'
    : trip.arrivalSocPct < (isPhev ? (vehicle.socFloorPct ?? 25) + 5 : 10)
      ? 'warn'
      : 'ok';

  const b = trip.breakdown;
  const maxJ = Math.max(b.rollingJ, b.aeroJ, Math.abs(b.gradeJ), b.hvacJ, b.regenJ);

  let phevHtml = '';
  if (isPhev) {
    phevHtml = `
      ${trip.evRangeEndM !== undefined ? stat(STR.evRangeEnd, (trip.evRangeEndM / 1000).toFixed(1)) : ''}
      ${stat(STR.fuelUsed, `${(trip.fuelUsedL ?? 0).toFixed(1)} L (${(trip.litersPer100Km ?? 0).toFixed(1)} L/100 km)`)}
      ${stat(STR.fuelRemaining, `${(trip.fuelRemainingL ?? 0).toFixed(1)} L`, (trip.fuelRemainingL ?? 0) < 0 ? 'danger' : '')}
    `;
  }

  container.innerHTML = `
    <section class="panel-section">
      <h2>${STR.resultsTitle}</h2>
      ${alerts.map((w) => `<p class="alert ${trip.feasible ? 'alert-warn' : 'alert-danger'}">${w}</p>`).join('')}
      <div class="stats">
        ${stat(STR.distance, fmtKm(trip.totalDistanceM))}
        ${stat(STR.duration, fmtDuration(trip.totalDurationS))}
        ${stat(STR.energyUsed, fmtKwh(trip.batteryUsedJ))}
        ${stat(STR.avgConsumption, `${trip.kwhPer100Km.toFixed(1)} kWh/100 km`)}
        ${stat(
          STR.arrivalSoc,
          `${trip.arrivalSocPct.toFixed(0)} % (${trip.arrivalEnergyKwh.toFixed(1)} kWh)`,
          socClass,
        )}
        ${phevHtml}
      </div>
      <h3>${STR.breakdownTitle}</h3>
      <div class="bars">
        ${bar(STR.bdRolling, b.rollingJ, maxJ, '#64748b')}
        ${bar(STR.bdAero, b.aeroJ, maxJ, '#0ea5e9')}
        ${bar(STR.bdGrade, b.gradeJ, maxJ, '#a855f7')}
        ${bar(STR.bdHvac, b.hvacJ, maxJ, '#f59e0b')}
        ${bar(STR.bdRegen, -b.regenJ, maxJ, '#16a34a')}
      </div>
      ${segmentTable(trip, isPhev)}
    </section>
  `;
}

/** Tabla colapsable con el viaje agregado en ~15 tramos. */
function segmentTable(trip: TripResult, isPhev: boolean): string {
  const chunks = chunkSegments(trip, 15);
  if (chunks.length === 0) return '';
  const rows = chunks
    .map(
      (c) => `
      <tr>
        <td>${(c.fromM / 1000).toFixed(0)}–${(c.toM / 1000).toFixed(0)}</td>
        <td>${Math.round(c.avgSpeedKmh)}</td>
        <td>${(c.avgGrade * 100).toFixed(1)} %</td>
        <td>${jToKwh(c.energyJ).toFixed(2)}</td>
        <td>${c.socEndPct.toFixed(0)} %</td>
        ${isPhev ? `<td>${c.mode === 'ice' ? '⛽' : '🔋'}</td>` : ''}
      </tr>`,
    )
    .join('');
  return `
    <details class="segments">
      <summary>Detalle por tramos</summary>
      <table>
        <thead>
          <tr><th>km</th><th>km/h</th><th>Pend.</th><th>kWh</th><th>SoC</th>${isPhev ? '<th>Modo</th>' : ''}</tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </details>`;
}

interface SegmentChunk {
  fromM: number;
  toM: number;
  avgSpeedKmh: number;
  avgGrade: number;
  energyJ: number;
  socEndPct: number;
  mode: 'ev' | 'ice';
}

function chunkSegments(trip: TripResult, target: number): SegmentChunk[] {
  if (trip.segments.length === 0 || trip.totalDistanceM <= 0) return [];
  const chunkM = trip.totalDistanceM / target;
  const chunks: SegmentChunk[] = [];
  let cursorM = 0;
  let acc: SegmentChunk | null = null;
  let accTimeS = 0;
  let iceM = 0;

  for (const s of trip.segments) {
    if (!acc) {
      acc = {
        fromM: cursorM,
        toM: cursorM,
        avgSpeedKmh: 0,
        avgGrade: 0,
        energyJ: 0,
        socEndPct: s.socEndPct,
        mode: 'ev',
      };
      accTimeS = 0;
      iceM = 0;
    }
    acc.toM += s.distanceM;
    accTimeS += s.durationS;
    acc.avgGrade += s.grade * s.distanceM;
    acc.energyJ += -s.batteryDeltaJ;
    acc.socEndPct = s.socEndPct;
    if (s.mode === 'ice') iceM += s.distanceM;
    cursorM += s.distanceM;
    if (acc.toM - acc.fromM >= chunkM) {
      finishChunk(acc, accTimeS, iceM);
      chunks.push(acc);
      acc = null;
    }
  }
  if (acc && acc.toM > acc.fromM) {
    finishChunk(acc, accTimeS, iceM);
    chunks.push(acc);
  }
  return chunks;
}

function finishChunk(c: SegmentChunk, timeS: number, iceM: number): void {
  const distM = c.toM - c.fromM;
  c.avgSpeedKmh = timeS > 0 ? (distM / timeS) * 3.6 : 0;
  c.avgGrade = distM > 0 ? c.avgGrade / distM : 0;
  c.mode = iceM > distM / 2 ? 'ice' : 'ev';
}

export function renderError(container: HTMLElement, message: string): void {
  container.innerHTML = `<section class="panel-section"><p class="alert alert-danger">${message}</p></section>`;
}

export function renderProgress(container: HTMLElement, message: string): void {
  container.innerHTML = `<section class="panel-section"><p class="progress">${message}</p></section>`;
}
