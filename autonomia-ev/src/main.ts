import './style.css';
import { FallbackElevationProvider } from './api/elevation';
import {
  MockElevationProvider,
  MockRoutingProvider,
  mockWeatherAlongRoute,
} from './api/mock';
import { OsrmProvider } from './api/routing';
import { getWeatherAlongRoute } from './api/weather';
import { STR } from './i18n/strings';
import { perSampleWhPerKm, runCalculation, type Providers } from './state';
import { renderElevationChart } from './ui/elevationChart';
import { consumptionColor, createMap } from './ui/map';
import { renderPanel } from './ui/panel';
import { renderError, renderProgress, renderResults } from './ui/results';
import { renderSearch } from './ui/search';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <aside id="sidebar">
    <header>
      <h1>${STR.appTitle}</h1>
      <p class="subtitle">${STR.appSubtitle}</p>
    </header>
    <div id="search"></div>
    <div id="panel"></div>
    <div id="results"></div>
    <div id="chart"></div>
  </aside>
  <div id="map"></div>
`;

const useMock = new URLSearchParams(location.search).has('mock');
const providers: Providers = useMock
  ? {
      routing: new MockRoutingProvider(),
      elevation: new MockElevationProvider(),
      weather: mockWeatherAlongRoute,
    }
  : {
      routing: new OsrmProvider(),
      elevation: new FallbackElevationProvider(),
      weather: getWeatherAlongRoute,
    };

const map = createMap(document.querySelector('#map')!);
const panel = renderPanel(document.querySelector('#panel')!);
const resultsEl = document.querySelector<HTMLElement>('#results')!;
const chartEl = document.querySelector<HTMLElement>('#chart')!;

renderSearch(document.querySelector('#search')!, (which, coord) => {
  map.setPoint(which, coord);
});

panel.onClear(() => {
  map.clearPoints();
  resultsEl.innerHTML = '';
  chartEl.innerHTML = '';
});

panel.onCalculate(async () => {
  const { a, b } = map.getPoints();
  if (!a || !b) {
    renderError(resultsEl, STR.errNoPoints);
    return;
  }
  panel.setBusy(true);
  chartEl.innerHTML = '';
  map.clearRoute();
  try {
    const vehicle = panel.getVehicle();
    const options = panel.getTripOptions();
    const output = await runCalculation(a, b, vehicle, options, providers, (msg) =>
      renderProgress(resultsEl, msg),
    );
    const whPerKm = perSampleWhPerKm(output.samples, output.trip, vehicle);
    renderResults(resultsEl, output.trip, vehicle, output.warnings);
    map.drawRoute(
      output.samples.map((s) => s.coord),
      whPerKm.map(consumptionColor),
    );
    map.fitRoute();
    if (output.elevationsM) {
      renderElevationChart(chartEl, output.samples, output.elevationsM, whPerKm);
    }
  } catch (e) {
    renderError(resultsEl, e instanceof Error && 'messageEs' in e ? (e as { messageEs: string }).messageEs : STR.errRouting);
  } finally {
    panel.setBusy(false);
  }
});
