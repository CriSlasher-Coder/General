import type { LonLat } from '../geo/geometry';

export class GeolocationError extends Error {
  constructor(public readonly messageEs: string) {
    super(messageEs);
    this.name = 'GeolocationError';
  }
}

/**
 * Obtiene la ubicación actual del dispositivo como [lon, lat] usando la API
 * de geolocalización del navegador. Requiere contexto seguro (HTTPS) y
 * permiso del usuario; los errores se traducen a mensajes en español.
 */
export function getCurrentLocation(timeoutMs = 12_000): Promise<LonLat> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new GeolocationError('Tu navegador no permite usar la ubicación.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve([pos.coords.longitude, pos.coords.latitude]),
      (err) => reject(new GeolocationError(geoErrorEs(err))),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}

function geoErrorEs(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return 'Permiso de ubicación denegado. Actívalo para usar tu posición.';
    case err.POSITION_UNAVAILABLE:
      return 'No se pudo determinar tu ubicación.';
    case err.TIMEOUT:
      return 'La ubicación demoró demasiado en obtenerse.';
    default:
      return 'No se pudo obtener tu ubicación.';
  }
}
