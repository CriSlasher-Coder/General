# Autonomía EV

Calculadora de energía de viaje para autos eléctricos (EV) e híbridos
enchufables (PHEV). Selecciona origen y destino en el mapa y la app estima
con cuánta batería (y bencina, en PHEV) llegarás, considerando:

- **Elevación del terreno**: las subidas cuestan energía y las bajadas
  regeneran (con límite de potencia de regeneración).
- **Velocidad por tramo**: derivada de los límites legales y la clase de
  vía de OpenStreetMap (vía OSRM).
- **Viento y temperatura**: componente de viento en contra/a favor en el
  arrastre aerodinámico, densidad del aire por altitud/temperatura y
  pérdida de eficiencia de batería con frío.
- **Climatización**: calefacción/aire acondicionado según temperatura
  exterior.
- **Carga extra**: ocupantes y equipaje.
- **Modo híbrido (PHEV)**: usa la batería hasta un piso de seguridad
  configurable (25 % por defecto, como los BYD DM-i) y continúa a bencina,
  reportando el km de transición, litros consumidos y restantes.

## Uso

```bash
npm install
npm run dev        # abre http://localhost:5173
npm test           # suite de tests (modelo físico, geometría, APIs)
npm run build      # build estático en dist/ (deployable en GitHub Pages)
```

Agrega `?mock=1` a la URL para usar datos sintéticos sin llamar a las APIs
externas (útil para desarrollo sin red).

## Cómo se usa la app

1. Haz clic en el mapa para fijar **origen** (verde) y **destino** (rojo),
   o busca direcciones con la caja de búsqueda. Los marcadores se pueden
   arrastrar.
2. Elige **marca → modelo** del catálogo (vehículos populares en Chile,
   incluyendo BYD Song Pro/Plus DM-i, Smart #3, Tesla, etc.). Los valores
   son aproximados: el botón «Buscar especificaciones en línea» abre una
   búsqueda web para verificar, y **todos los campos son editables**.
3. Ajusta batería inicial, carga extra y climatización, y presiona
   **Calcular**.
4. Revisa el SoC de llegada, el desglose de energía, la ruta coloreada por
   consumo (verde = regenerando, rojo = consumo alto) y el perfil de
   elevación.

## Servicios externos (gratuitos, sin API key)

| Servicio | Uso |
| --- | --- |
| [OSRM](https://router.project-osrm.org) (demo) | Ruta y velocidad por segmento |
| [Open Topo Data](https://www.opentopodata.org) (srtm30m) | Elevación (fallback: [Open-Elevation](https://open-elevation.com)) |
| [Open-Meteo](https://open-meteo.com) | Viento y temperatura a lo largo de la ruta |
| [Nominatim](https://nominatim.org) | Búsqueda de direcciones |

Si elevación o clima fallan, el cálculo continúa degradado con un aviso.

## Modelo físico (resumen)

Por tramo de ruta (~200 muestras): fuerzas de rodadura
(`Crr·m·g·cosθ`), pendiente (`m·g·sinθ`) y arrastre aerodinámico
(`½ρ·Cd·A·v_rel²` con viento y densidad por altitud). La potencia en rueda
se convierte a consumo de batería con la eficiencia del tren motriz, un
factor real (+5 %) y un derate por frío; en descensos se regenera con
límite de potencia. El perfil de elevación se suaviza (media móvil ±300 m)
porque el ruido del DEM arruina las pendientes. Modelo de crucero
estacionario: las aceleraciones no se simulan individualmente.

Los resultados son **estimaciones**: la precisión depende de los
parámetros del vehículo y de las condiciones reales del viaje.
