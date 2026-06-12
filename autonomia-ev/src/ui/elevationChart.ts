import type { SampledPoint } from '../geo/geometry';
import { consumptionColor } from './map';

const W = 360;
const H = 140;
const PAD = { left: 38, right: 8, top: 8, bottom: 18 };

/**
 * Perfil de elevación en SVG: área por tramo coloreada según consumo
 * (verde = regenerando, rojo = consumo alto) y tooltip al pasar el mouse.
 */
export function renderElevationChart(
  container: HTMLElement,
  samples: SampledPoint[],
  elevationsM: number[],
  whPerKm: number[],
): void {
  if (samples.length < 2 || elevationsM.length !== samples.length) {
    container.innerHTML = '';
    return;
  }
  const totalM = samples[samples.length - 1].distanceM;
  const minE = Math.min(...elevationsM);
  const maxE = Math.max(...elevationsM);
  const span = Math.max(50, maxE - minE);

  const x = (m: number): number =>
    PAD.left + (m / totalM) * (W - PAD.left - PAD.right);
  const y = (e: number): number =>
    PAD.top + (1 - (e - minE) / span) * (H - PAD.top - PAD.bottom);

  let slices = '';
  for (let i = 0; i < samples.length - 1; i++) {
    const x1 = x(samples[i].distanceM);
    const x2 = x(samples[i + 1].distanceM);
    const y1 = y(elevationsM[i]);
    const y2 = y(elevationsM[i + 1]);
    const base = H - PAD.bottom;
    const color = consumptionColor(whPerKm[i] ?? 0);
    slices += `<polygon points="${x1},${base} ${x1},${y1} ${x2},${y2} ${x2},${base}" fill="${color}" opacity="0.75"/>`;
  }

  const line = samples
    .map((s, i) => `${i === 0 ? 'M' : 'L'}${x(s.distanceM).toFixed(1)},${y(elevationsM[i]).toFixed(1)}`)
    .join(' ');

  const yTicks = [minE, minE + span / 2, minE + span]
    .map((e) => {
      const yy = y(e);
      return `<text x="${PAD.left - 4}" y="${yy + 3}" text-anchor="end" class="tick">${Math.round(e)}</text>
              <line x1="${PAD.left}" y1="${yy}" x2="${W - PAD.right}" y2="${yy}" class="grid"/>`;
    })
    .join('');
  const xTicks = [0, 0.5, 1]
    .map((f) => {
      const m = f * totalM;
      return `<text x="${x(m)}" y="${H - 4}" text-anchor="middle" class="tick">${Math.round(m / 1000)} km</text>`;
    })
    .join('');

  container.innerHTML = `
    <section class="panel-section">
      <h3>Perfil de elevación (m)</h3>
      <svg viewBox="0 0 ${W} ${H}" class="elevation-chart" role="img">
        ${yTicks}${slices}
        <path d="${line}" fill="none" stroke="#334155" stroke-width="1.5"/>
        ${xTicks}
        <line id="chart-cursor" x1="0" y1="${PAD.top}" x2="0" y2="${H - PAD.bottom}" stroke="#0f172a" stroke-dasharray="3 2" visibility="hidden"/>
      </svg>
      <div id="chart-tooltip" class="hint"></div>
    </section>
  `;

  const svg = container.querySelector<SVGSVGElement>('svg')!;
  const cursor = container.querySelector<SVGLineElement>('#chart-cursor')!;
  const tooltip = container.querySelector<HTMLElement>('#chart-tooltip')!;
  svg.addEventListener('mousemove', (ev) => {
    const rect = svg.getBoundingClientRect();
    const fx = ((ev.clientX - rect.left) / rect.width) * W;
    const m = Math.max(0, Math.min(totalM, ((fx - PAD.left) / (W - PAD.left - PAD.right)) * totalM));
    let i = samples.findIndex((s) => s.distanceM >= m);
    if (i < 0) i = samples.length - 1;
    cursor.setAttribute('x1', String(x(m)));
    cursor.setAttribute('x2', String(x(m)));
    cursor.setAttribute('visibility', 'visible');
    const wk = whPerKm[Math.max(0, Math.min(i - 1, whPerKm.length - 1))] ?? 0;
    tooltip.textContent =
      `km ${(m / 1000).toFixed(1)} · ${Math.round(elevationsM[i])} m s.n.m. · ` +
      `${wk < 0 ? 'regenerando' : `${Math.round(wk)} Wh/km`}`;
  });
  svg.addEventListener('mouseleave', () => {
    cursor.setAttribute('visibility', 'hidden');
    tooltip.textContent = '';
  });
}
