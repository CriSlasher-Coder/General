import type { LonLat } from '../geo/geometry';
import type { Powertrain } from '../physics/types';

/** Resultado real del viaje, capturado desde la pantalla del auto. */
export interface ActualResult {
  /** Consumo medio real (kWh/100 km). */
  kwhPer100Km: number;
  /** Batería al llegar (%). */
  arrivalSocPct: number;
  /** Velocidad promedio real (km/h). */
  avgSpeedKmh: number;
  /** Foto del tablero (data URL JPEG comprimida), opcional. */
  photoDataUrl?: string;
  notes?: string;
}

export interface PredictedResult {
  kwhPer100Km: number;
  arrivalSocPct: number;
  avgSpeedKmh: number;
  /** Factor de calibración aplicado al generar esta predicción. */
  calibrationUsed: number;
}

export interface TripPlace {
  coord: LonLat;
  label: string;
}

export interface TripRecord {
  id: string;
  createdAt: string;
  origin: TripPlace;
  destination: TripPlace;
  /** Clave de agrupación para calibración: "marca|modelo". */
  vehicleKey: string;
  vehicleLabel: string;
  powertrain: Powertrain;
  distanceKm: number;
  predicted: PredictedResult;
  actual?: ActualResult;
}

const STORAGE_KEY = 'autonomia-ev:history';
const MAX_RECORDS = 100;

export interface CalibrationInfo {
  factor: number;
  /** Cantidad de viajes con resultado real que respaldan el factor. */
  count: number;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

/**
 * Factor de calibración para un vehículo: razón entre energía real y energía
 * predicha (base, sin calibrar) de sus viajes registrados, ponderada por
 * distancia. Acotado a [0.5, 2] y solo si hay al menos un viaje con resultado.
 *
 * Para cada registro, la predicción base se recupera dividiendo la predicción
 * mostrada por la calibración que se usó entonces, de modo que el factor sea
 * estable aunque la predicción ya estuviera calibrada.
 */
export function calibrationFor(records: TripRecord[], vehicleKey: string): CalibrationInfo {
  const withActual = records.filter((r) => r.vehicleKey === vehicleKey && r.actual);
  if (withActual.length === 0) return { factor: 1, count: 0 };
  let predEnergy = 0;
  let actualEnergy = 0;
  for (const r of withActual) {
    const dist = Math.max(0, r.distanceKm);
    const basePred = r.predicted.kwhPer100Km / (r.predicted.calibrationUsed || 1);
    predEnergy += basePred * dist;
    actualEnergy += r.actual!.kwhPer100Km * dist;
  }
  if (predEnergy <= 0) return { factor: 1, count: withActual.length };
  return { factor: clamp(actualEnergy / predEnergy, 0.5, 2), count: withActual.length };
}

export function loadHistory(): TripRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TripRecord[]) : [];
  } catch {
    return [];
  }
}

function persist(records: TripRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(0, MAX_RECORDS)));
  } catch {
    // localStorage lleno o no disponible: se ignora silenciosamente.
  }
}

export function addTrip(record: TripRecord): TripRecord[] {
  const records = [record, ...loadHistory()];
  persist(records);
  return records;
}

export function updateActual(id: string, actual: ActualResult): TripRecord[] {
  const records = loadHistory().map((r) => (r.id === id ? { ...r, actual } : r));
  persist(records);
  return records;
}

export function deleteTrip(id: string): TripRecord[] {
  const records = loadHistory().filter((r) => r.id !== id);
  persist(records);
  return records;
}

export function newTripId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
