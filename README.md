# Etapa — Dashboard de entrenamiento de ciclismo

Dashboard web en español para analizar salidas de ciclismo a partir de archivos **`.fit`** y **`.gpx`** directamente en el navegador, con soporte opcional para importar actividades desde **Strava**.

## Funcionalidades principales

- **Carga local de `.fit` y `.gpx`**: Arrastra y suelta uno o varios archivos; se procesan en el navegador y se guardan localmente en `IndexedDB`. Incluye un archivo de prueba en `sample-rides/alto-de-patios.gpx`.
- **Mapa topográfico y perfil sincronizados**: Inspecciona altitud, pendiente, potencia, frecuencia cardíaca, velocidad y cadencia punto por punto con marcador en vivo sobre el recorrido.
- **Métricas de entrenamiento**: Potencia Normalizada (NP), Factor de Intensidad (IF), TSS (con respaldo por pulso si no hay potenciómetro), zonas de potencia Coggan (Z1–Z7), zonas de FC (Z1–Z5), esfuerzos pico (`5 s`, `1 min`, `5 min`, `20 min`) y parciales cada 5 km.
- **Vista de temporada**: Volumen semanal (últimas 8 semanas) y curva de Aptitud (CTL), Fatiga (ATL) y Forma (TSB) de los últimos 42 días.
- **Conexión opcional con Strava**: Flujo OAuth2 (`Client ID` + `Client Secret`) o ingreso rápido mediante `Access Token` con guía paso a paso en español.

## Requisitos e inicio rápido

```bash
npm install
npm run dev
```

Abre la URL local que muestre Vite (por defecto `http://localhost:5173`).

## Compilar para producción

```bash
npm run build
```

## Conexión con Strava (opcional)

1. Crea una aplicación en [strava.com/settings/api](https://www.strava.com/settings/api).
2. Configura **Authorization Callback Domain** como `localhost` para pruebas locales (o tu dominio en producción).
3. Abre el botón **Strava** en Etapa e ingresa tu `Client ID` y `Client Secret`, o pega un `Access Token` temporal para probar de inmediato.

> Tus archivos y credenciales se mantienen localmente en tu navegador (`IndexedDB` y `localStorage`).
