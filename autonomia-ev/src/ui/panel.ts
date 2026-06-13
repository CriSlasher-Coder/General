import { STR } from '../i18n/strings';
import type { HvacMode, TripOptions, VehicleParams } from '../physics/types';
import { CATALOG, findModel, specsSearchUrl } from '../vehicles/catalog';

const STORAGE_KEY = 'autonomia-ev:panel';

interface PanelState {
  brand: string;
  model: string;
  params: VehicleParams;
  initialSocPct: number;
  initialFuelL: number;
  extraLoadKg: number;
  hvac: HvacMode;
}

export interface PanelController {
  getVehicle(): VehicleParams;
  getTripOptions(): TripOptions;
  /** Clave de agrupación para el historial/calibración: "marca|modelo". */
  getVehicleKey(): string;
  getVehicleLabel(): string;
  onCalculate(cb: () => void): void;
  onClear(cb: () => void): void;
  /** Se invoca al cambiar la marca o el modelo seleccionado. */
  onVehicleChange(cb: () => void): void;
  setBusy(busy: boolean): void;
}

function numberField(id: string, label: string, value: number, step = 'any'): string {
  return `
    <label class="field">
      <span>${label}</span>
      <input type="number" id="${id}" value="${value}" step="${step}" />
    </label>`;
}

export function renderPanel(container: HTMLElement): PanelController {
  const saved = loadState();
  const initialBrand = saved?.brand ?? CATALOG[0].brand;
  const initialModel = saved?.model ?? CATALOG[0].models[0].model;
  const initialParams =
    saved?.params ?? findModel(initialBrand, initialModel)!.params;

  container.innerHTML = `
    <section class="panel-section">
      <h2>${STR.vehicleSection}</h2>
      <div class="row">
        <label class="field"><span>${STR.brand}</span><select id="brand"></select></label>
        <label class="field"><span>${STR.model}</span><select id="model"></select></label>
      </div>
      <button type="button" id="search-specs" class="link-btn">🔎 ${STR.searchSpecs}</button>
      <p class="hint">${STR.specsNote}</p>
      <div class="grid2">
        ${numberField('massKg', STR.massKg, initialParams.massKg, '1')}
        ${numberField('batteryKwh', STR.batteryKwh, initialParams.batteryCapacityKwh, '0.1')}
        ${numberField('cd', STR.cd, initialParams.cd, '0.01')}
        ${numberField('frontalArea', STR.frontalArea, initialParams.frontalAreaM2, '0.05')}
        ${numberField('crr', STR.crr, initialParams.crr, '0.001')}
        ${numberField('drivetrainEff', STR.drivetrainEff, Math.round(initialParams.drivetrainEff * 100), '1')}
        ${numberField('regenEff', STR.regenEff, Math.round(initialParams.regenEff * 100), '1')}
        ${numberField('maxRegenKw', STR.maxRegenKw, initialParams.maxRegenPowerW / 1000, '1')}
      </div>
      <div class="grid2 phev-only">
        ${numberField('socFloor', STR.socFloor, initialParams.socFloorPct ?? 25, '1')}
        ${numberField('fuelTank', STR.fuelTank, initialParams.fuelTankL ?? 60, '1')}
        ${numberField('iceEff', STR.iceEff, Math.round((initialParams.iceEffectiveEff ?? 0.34) * 100), '1')}
      </div>
    </section>
    <section class="panel-section">
      <h2>${STR.tripSection}</h2>
      <div class="grid2">
        ${numberField('initialSoc', STR.initialSoc, saved?.initialSocPct ?? 90, '1')}
        <span class="phev-only-wrap">${numberField('initialFuel', STR.initialFuel, saved?.initialFuelL ?? initialParams.fuelTankL ?? 60, '1')}</span>
        ${numberField('extraLoad', STR.extraLoad, saved?.extraLoadKg ?? 75, '5')}
        <label class="field">
          <span>${STR.hvacLabel}</span>
          <select id="hvac">
            <option value="off">${STR.hvacOff}</option>
            <option value="auto" selected>${STR.hvacAuto}</option>
          </select>
        </label>
      </div>
      <div class="row buttons">
        <button type="button" id="calculate" class="primary">${STR.calculate}</button>
        <button type="button" id="clear">${STR.clear}</button>
      </div>
      <p class="hint">${STR.mapHint}</p>
    </section>
  `;

  const $ = <T extends HTMLElement>(id: string): T =>
    container.querySelector<T>(`#${id}`)!;
  const num = (id: string): number => parseFloat($<HTMLInputElement>(id).value) || 0;

  const brandSel = $<HTMLSelectElement>('brand');
  const modelSel = $<HTMLSelectElement>('model');
  for (const b of CATALOG) {
    brandSel.add(new Option(b.brand, b.brand));
  }
  brandSel.value = initialBrand;

  function fillModels(brand: string, selected?: string): void {
    modelSel.innerHTML = '';
    const models = CATALOG.find((b) => b.brand === brand)?.models ?? [];
    for (const m of models) modelSel.add(new Option(m.model, m.model));
    if (selected && models.some((m) => m.model === selected)) modelSel.value = selected;
  }
  fillModels(initialBrand, initialModel);
  if (saved) $<HTMLSelectElement>('hvac').value = saved.hvac;

  let powertrain = initialParams.powertrain;

  function applyParams(p: VehicleParams): void {
    powertrain = p.powertrain;
    $<HTMLInputElement>('massKg').value = String(p.massKg);
    $<HTMLInputElement>('batteryKwh').value = String(p.batteryCapacityKwh);
    $<HTMLInputElement>('cd').value = String(p.cd);
    $<HTMLInputElement>('frontalArea').value = String(p.frontalAreaM2);
    $<HTMLInputElement>('crr').value = String(p.crr);
    $<HTMLInputElement>('drivetrainEff').value = String(Math.round(p.drivetrainEff * 100));
    $<HTMLInputElement>('regenEff').value = String(Math.round(p.regenEff * 100));
    $<HTMLInputElement>('maxRegenKw').value = String(p.maxRegenPowerW / 1000);
    $<HTMLInputElement>('socFloor').value = String(p.socFloorPct ?? 25);
    $<HTMLInputElement>('fuelTank').value = String(p.fuelTankL ?? 60);
    $<HTMLInputElement>('iceEff').value = String(Math.round((p.iceEffectiveEff ?? 0.34) * 100));
    if (p.fuelTankL) $<HTMLInputElement>('initialFuel').value = String(p.fuelTankL);
    updatePhevVisibility();
  }

  function updatePhevVisibility(): void {
    container.querySelectorAll<HTMLElement>('.phev-only, .phev-only-wrap').forEach((el) => {
      el.style.display = powertrain === 'phev' ? '' : 'none';
    });
  }
  updatePhevVisibility();

  function getVehicle(): VehicleParams {
    const v: VehicleParams = {
      powertrain,
      massKg: num('massKg'),
      cd: num('cd'),
      frontalAreaM2: num('frontalArea'),
      crr: num('crr'),
      drivetrainEff: num('drivetrainEff') / 100,
      regenEff: num('regenEff') / 100,
      maxRegenPowerW: num('maxRegenKw') * 1000,
      batteryCapacityKwh: num('batteryKwh'),
    };
    if (powertrain === 'phev') {
      v.socFloorPct = num('socFloor');
      v.fuelTankL = num('fuelTank');
      v.iceEffectiveEff = num('iceEff') / 100;
    }
    return v;
  }

  function getTripOptions(): TripOptions {
    const opts: TripOptions = {
      initialSocPct: num('initialSoc'),
      extraLoadKg: num('extraLoad'),
      hvac: $<HTMLSelectElement>('hvac').value as HvacMode,
    };
    if (powertrain === 'phev') opts.initialFuelL = num('initialFuel');
    return opts;
  }

  function persist(): void {
    const state: PanelState = {
      brand: brandSel.value,
      model: modelSel.value,
      params: getVehicle(),
      initialSocPct: num('initialSoc'),
      initialFuelL: num('initialFuel'),
      extraLoadKg: num('extraLoad'),
      hvac: $<HTMLSelectElement>('hvac').value as HvacMode,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  let vehicleChangeCb: () => void = () => {};
  brandSel.addEventListener('change', () => {
    fillModels(brandSel.value);
    const m = findModel(brandSel.value, modelSel.value);
    if (m) applyParams(m.params);
    persist();
    vehicleChangeCb();
  });
  modelSel.addEventListener('change', () => {
    const m = findModel(brandSel.value, modelSel.value);
    if (m) applyParams(m.params);
    persist();
    vehicleChangeCb();
  });
  container.addEventListener('change', persist);

  $<HTMLButtonElement>('search-specs').addEventListener('click', () => {
    window.open(specsSearchUrl(brandSel.value, modelSel.value), '_blank', 'noopener');
  });

  let calcCb: () => void = () => {};
  let clearCb: () => void = () => {};
  $<HTMLButtonElement>('calculate').addEventListener('click', () => calcCb());
  $<HTMLButtonElement>('clear').addEventListener('click', () => clearCb());

  return {
    getVehicle,
    getTripOptions,
    getVehicleKey: () => `${brandSel.value}|${modelSel.value}`,
    getVehicleLabel: () => `${brandSel.value} ${modelSel.value}`,
    onCalculate(cb) {
      calcCb = cb;
    },
    onClear(cb) {
      clearCb = cb;
    },
    onVehicleChange(cb) {
      vehicleChangeCb = cb;
    },
    setBusy(busy) {
      $<HTMLButtonElement>('calculate').disabled = busy;
    },
  };
}

function loadState(): PanelState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PanelState) : null;
  } catch {
    return null;
  }
}
