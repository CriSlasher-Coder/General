/** Aceleración de gravedad estándar (m/s²). */
export const G = 9.80665;

/** Constante específica del aire seco (J/(kg·K)). */
export const R_AIR = 287.05;

/** Presión atmosférica a nivel del mar (Pa). */
export const P0 = 101_325;

/** Altura de escala de la atmósfera para presión (m). */
export const ATM_SCALE_HEIGHT_M = 8434;

/** Energía química de la bencina (kWh por litro). */
export const GASOLINE_KWH_PER_L = 8.9;

/** Factor real por defecto: cubre aceleraciones/frenadas no modeladas. */
export const DEFAULT_REAL_WORLD_FACTOR = 1.05;

/** Histéresis de SoC para volver de modo bencina a modo EV (puntos %). */
export const PHEV_SOC_HYSTERESIS_PCT = 2;
