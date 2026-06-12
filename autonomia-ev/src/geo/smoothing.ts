/**
 * Suavizado del perfil de elevación. Los DEM públicos (SRTM) tienen ruido
 * de varios metros entre muestras contiguas; sin suavizar, las pendientes
 * resultantes destruyen el cálculo de energía.
 */

/**
 * Media móvil ponderada por distancia (ventana ±windowM, peso triangular),
 * aplicada `passes` veces. `distancesM` debe ser creciente.
 */
export function smoothElevations(
  distancesM: number[],
  elevationsM: number[],
  windowM = 300,
  passes = 2,
): number[] {
  let current = elevationsM.slice();
  for (let p = 0; p < passes; p++) {
    const next = new Array<number>(current.length);
    for (let i = 0; i < current.length; i++) {
      let weightSum = 0;
      let valueSum = 0;
      for (let j = i; j >= 0; j--) {
        const d = distancesM[i] - distancesM[j];
        if (d > windowM) break;
        const w = 1 - d / windowM;
        weightSum += w;
        valueSum += w * current[j];
      }
      for (let j = i + 1; j < current.length; j++) {
        const d = distancesM[j] - distancesM[i];
        if (d > windowM) break;
        const w = 1 - d / windowM;
        weightSum += w;
        valueSum += w * current[j];
      }
      next[i] = valueSum / weightSum;
    }
    current = next;
  }
  return current;
}

/**
 * Pendientes (tan θ, con signo) entre puntos consecutivos del perfil,
 * acotadas a ±maxGrade. Devuelve n−1 valores.
 */
export function gradesFromProfile(
  distancesM: number[],
  elevationsM: number[],
  maxGrade = 0.12,
): number[] {
  const grades = new Array<number>(distancesM.length - 1);
  for (let i = 0; i < grades.length; i++) {
    const dd = distancesM[i + 1] - distancesM[i];
    const grade = dd > 0 ? (elevationsM[i + 1] - elevationsM[i]) / dd : 0;
    grades[i] = Math.max(-maxGrade, Math.min(maxGrade, grade));
  }
  return grades;
}
