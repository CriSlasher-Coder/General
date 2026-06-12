/** Textos de la interfaz, centralizados. */
export const STR = {
  appTitle: 'Autonomía EV',
  appSubtitle: 'Calculadora de energía de viaje',

  // Errores de servicios externos
  errRouting: 'El servicio de rutas no está disponible. Intenta de nuevo en unos minutos.',
  errNoRoute: 'No se encontró una ruta entre los puntos seleccionados.',
  errElevation: 'No se pudo obtener la elevación del terreno.',
  errWeather: 'No se pudo obtener el clima.',
  errGeocoding: 'No se pudo buscar la dirección.',
  errTimeout: 'El servicio externo demoró demasiado en responder.',

  // Avisos de degradación
  warnNoElevation: 'Cálculo sin pendientes: no se pudo obtener la elevación.',
  warnNoWeather: 'Clima no disponible: se asume 15 °C sin viento.',

  // Progreso
  progressRoute: 'Calculando ruta…',
  progressElevation: 'Obteniendo elevación…',
  progressWeather: 'Consultando clima…',
  progressSimulating: 'Simulando consumo…',
} as const;
