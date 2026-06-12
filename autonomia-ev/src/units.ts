// Conversiones de unidades. Internamente todo el cálculo usa SI
// (metros, segundos, kg, watts, joules, radianes); estas funciones
// se usan solo en los bordes (APIs y UI).

export const J_PER_KWH = 3_600_000;

export function kmhToMps(kmh: number): number {
  return kmh / 3.6;
}

export function mpsToKmh(mps: number): number {
  return mps * 3.6;
}

export function kwhToJ(kwh: number): number {
  return kwh * J_PER_KWH;
}

export function jToKwh(j: number): number {
  return j / J_PER_KWH;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function celsiusToKelvin(c: number): number {
  return c + 273.15;
}
