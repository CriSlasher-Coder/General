import './style.css';
import { FallbackElevationProvider } from './api/elevation';
import { getCurrentLocation } from './api/geolocation';
import {
  MockElevationProvider,
  MockRoutingProvider,
  mockCurrentLocation,
  mockGeocode,
  mockReverseGeocode,
  mockWeatherAlongRoute,
} from './api/mock';
import { geocode, reverseGeocode } from './api/nominatim';
import { OsrmProvider } from './api/routing';
import { getWeatherAlongRoute } from './api/weather';
import type { LonLat } from './geo/geometry';
import { haversineM } from './geo/geometry';
import { STR } from './i18n/strings';
import { perSampleWhPerKm, runCalculation, type Providers } from './state';
import {
  addTrip,
  calibrationFor,
  deleteTrip,
  loadHistory,
  newTripId,
  updateActual,
  type ActualResult,
  type TripRecord,
} from './trips/history';
import { renderElevationChart } from './ui/elevationChart';
import { renderHistory } from './ui/history';
import { fileToCompressedDataUrl } from './ui/image';
import { renderLocations, type Which } from './ui/locations';
import { consumptionColor, createMap } from './ui/map';
import { renderPanel } from './ui/panel';
import { renderError, renderProgress, renderResults } from './ui/results';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <aside id="sidebar">
    <header>
      <h1>${STR.appTitle}</h1>
      <p class="subtitle">${STR.appSubtitle}</p>
    </header>
    <div id="locations"></div>
    <div id="panel"></div>
    <div id="results"></div>
    <div id="chart"></div>
    <div id="history"></div>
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
const historyEl = document.querySelector<HTMLElement>('#history')!;

let records: TripRecord[] = loadHistory();

const locations = renderLocations(document.querySelector('#locations')!, {
  geocode: useMock ? mockGeocode : geocode,
  reverseGeocode: useMock ? mockReverseGeocode : reverseGeocode,
  getCurrentLocation: useMock ? mockCurrentLocation : getCurrentLocation,
  onSet: (which, coord) => {
    programmatic = true;
    map.setPoint(which, coord);
    programmatic = false;
    prev[which] = coord;
  },
});

// Sincroniza clics y arrastres del mapa con los campos de dirección.
let programmatic = false;
const prev: Record<Which, LonLat | null> = { a: null, b: null };
map.onPointsChange((a, b) => {
  if (programmatic) return;
  reflect('a', a);
  reflect('b', b);
});
function reflect(which: Which, coord: LonLat | null): void {
  if (!coord) {
    prev[which] = null;
    return;
  }
  const before = prev[which];
  if (before && haversineM(before, coord) < 1) return;
  prev[which] = coord;
  locations.setFromMap(which, coord);
}

function refreshHistory(): void {
  const calibration = calibrationFor(records, panel.getVehicleKey());
  renderHistory(historyEl, records, calibration, {
    onSaveActual: (id: string, actual: ActualResult) => {
      records = updateActual(id, actual);
      refreshHistory();
    },
    onDelete: (id: string) => {
      records = deleteTrip(id);
      refreshHistory();
    },
    processPhoto: fileToCompressedDataUrl,
  });
}
refreshHistory();
panel.onVehicleChange(refreshHistory);

panel.onClear(() => {
  map.clearPoints();
  locations.clear();
  prev.a = null;
  prev.b = null;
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
    const calibration = calibrationFor(records, panel.getVehicleKey());
    options.calibrationFactor = calibration.factor;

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

    const trip = output.trip;
    records = addTrip({
      id: newTripId(),
      createdAt: new Date().toISOString(),
      origin: { coord: a, label: locations.getLabel('a') || STR.origin },
      destination: { coord: b, label: locations.getLabel('b') || STR.destination },
      vehicleKey: panel.getVehicleKey(),
      vehicleLabel: panel.getVehicleLabel(),
      powertrain: vehicle.powertrain,
      distanceKm: trip.totalDistanceM / 1000,
      predicted: {
        kwhPer100Km: trip.kwhPer100Km,
        arrivalSocPct: trip.arrivalSocPct,
        avgSpeedKmh: trip.totalDurationS > 0 ? (trip.totalDistanceM / trip.totalDurationS) * 3.6 : 0,
        calibrationUsed: calibration.factor,
      },
    });
    refreshHistory();
  } catch (e) {
    renderError(
      resultsEl,
      e instanceof Error && 'messageEs' in e ? (e as { messageEs: string }).messageEs : STR.errRouting,
    );
  } finally {
    panel.setBusy(false);
  }
});
