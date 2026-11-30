# Investigación de producto: funciones de entrenamiento de Strava, Garmin y Wahoo para Etapa

Alcance: funciones de **entrenamiento** que existen en Strava (suscripción), Garmin Connect y Wahoo SYSTM/ELEMNT y que Etapa todavía no tiene. No se modificó código de la app ni se hizo commit.

Las capturas están en esta misma carpeta. Cada una es una captura de una página pública de ayuda o marketing del fabricante (la URL está en cada sección). Las notas sobre fórmulas distinguen lo que dice la fuente oficial de lo que es propuesta nuestra.

---

## Lo que Etapa ya tiene (verificado en el código)

| Función | Dónde está | Notas |
|---|---|---|
| Carga de forma PMC (CTL 42 d, ATL 7 d, TSB) | `src/lib/seasonAnalytics.ts` (`computeSeasonDataset`, ~l. 934–960) | Equivale a **Fitness & Freshness** de Strava y a la carga de Garmin con otra métrica (TSS en vez de EPOC). |
| Ratio agudo:crónico (A:C) con etiquetas de estado | `seasonAnalytics.ts` (`acRatio`, `getAcStatusLabel`) | Equivale al *load ratio* de Garmin. Ya existe, así que no se propone. |
| Zonas Coggan Z1–Z7 y FC Z1–Z5 por salida y agregadas | `src/lib/analytics.ts` (`computePowerZones`, `computeHrZones`), `seasonAnalytics.ts` (`aggregateZonesForRides`), `ZonesPanel.tsx` | Base para la distribución de intensidad (función 2). |
| NP / IF / TSS con respaldo por FC | `analytics.ts` (`computeNormalizedPower`, `computeRideSummary`) | Carga por salida. Cubre parte de *Relative Effort*. |
| Esfuerzos pico 5 s / 1 min / 5 min / 20 min **por salida** | `analytics.ts` (`computePeakEfforts`) | Solo dentro de una salida. No hay curva de potencia a través de todas las salidas (función 1). |
| Subidas detectadas (HC a Cota, VAM, W/kg) | `src/lib/rideInsights.ts` (`detectClimbs`) | Detecta subidas pero no las compara entre salidas (función 3). |
| Desacople aeróbico, mejor esfuerzo sostenido | `rideInsights.ts` (`computeAerobicDecoupling`, `computeBestSustainedEffort`) | Ya existe. |
| FTP, peso, FC máx., LTHR en ajustes | `AthleteSettingsModal.tsx` | Se introducen a mano; no se estiman. |
| Constructor de entrenamientos por intervalos | `WorkoutBuilderView.tsx`, `src/types/workout.ts` | Ya existe. |

**Lo que no existe:** curva de potencia histórica, estimación de FTP, VO2max, recuperación/readiness, comparación de subidas repetidas, Training Effect (efecto aeróbico/anaeróbico), ritmo objetivo por subida.

---

## Ranking (impacto / esfuerzo)

| # | Función | Fuente | Impacto | Esfuerzo | Datos en Etapa |
|---|---|---|---|---|---|
| 1 | Curva de potencia histórica + perfil de ciclista 4DP + sugerencia de FTP | Wahoo SYSTM 4DP | Alto | S–M | Sí |
| 2 | Distribución de intensidad (Training Load Focus) | Garmin | Alto | M | Sí |
| 3 | Comparación de subidas repetidas (esfuerzo vs. PR) | Strava, Garmin ClimbPro | Alto (ciclismo de montaña) | M–L | Sí (lat/lon presentes) |
| 4 | Ritmo objetivo por subida | Garmin ClimbPro | Medio | M | Parcial (perfil GPX, FTP, peso) |
| 5 | Estimación de VO2max | Garmin | Medio-bajo | S (fórmula) / M (validación) | Sí, con potenciómetro |
| 6 | Readiness y tiempo de recuperación | Garmin | Alto | L | No (faltan sueño y VFC) |
| 7 | Esfuerzo relativo por zonas de FC (visible en la lista) | Strava *Relative Effort* | Bajo | S | Sí, ya parcial |

---

### 1. Curva de potencia histórica + perfil de ciclista 4DP + sugerencia de FTP

**Qué hace y por qué ayuda.** Wahoo resume la potencia en cuatro métricas: *Neuromuscular Power* (≈5 s), *Anaerobic Capacity* (1 min), *Maximal Aerobic Power* (5 min) y *FTP*. Con eso asigna un tipo de ciclista (por ejemplo, *Sprinter*, con los puntos de la captura). Etapa hoy solo mira los picos de **una** salida. Con una curva de potencia sobre todo el historial se ve el punto fuerte y el débil, y se puede sugerir un FTP real sin hacer un test aparte.

**Cómo se calcula (propuesta nuestra, no es el algoritmo de Wahoo).**
- Curva de potencia (PDC): para cada duración `d` en {5 s, 60 s, 300 s, 1200 s}, `PDC(d) = max sobre todas las salidas de [max_t media(P[t..t+d])]`. Se reutiliza `computePeakEfforts` por salida y se agrega.
- FTP sugerido: `FTP ≈ 0,95 × P20`, la convención clásica de Coggan. Wahoo dice en su soporte que el FTP sale de la potencia de 20 min, pero su blog lo define como la potencia sostenible durante ~1 h. Conviene mostrar la sugerencia como propuesta y dejar que el usuario la acepte.
- Tipo de ciclista: heurística propia que compara NM, AC y MAP en W/kg contra los demás. Wahoo no publica su método, así que no hay que copiarlo como si fuera el suyo.

**Datos en Etapa.** Sí. `TrackPoint.powerW` a 1 Hz en IndexedDB (`storage.ts`), `computePeakEfforts`, `settings.ftpWatts` y `weightKg`. Solo falta una agregación entre salidas y una vista de perfil.

**Esfuerzo:** S–M. La agregación es directa. La vista es lo más costoso.

**Fuentes:**
- Wahoo, SYSTM 4DP (perfil y tipos de ciclista): https://www.wahoofitness.com/systm
- Wahoo, blog "Going Beyond Threshold Power – The SYSTM 4DP Power Profile": https://www.wahoofitness.com/blog/going-beyond-threshold-power-the-systm-4dp-profile
- Wahoo, soporte "4DP (Four-Dimensional Power) Cycling Metrics": https://support.wahoofitness.com/hc/en-us/articles/360021387420 (**bloqueado por Cloudflare** para el navegador automatizado; se usó el blog y la página SYSTM, que sí cargan)

**Pantallazo (Wahoo SYSTM, perfil 4DP "Sprinter"):**

![Perfil 4DP de Wahoo SYSTM](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f1-4dp-wahoo.png)

---

### 2. Distribución de intensidad (Training Load Focus)

**Qué hace y por qué ayuda.** Garmin reparte la carga de las últimas semanas en tres categorías: **aeróbica baja**, **aeróbica alta** y **anaeróbica**. Indica si la carga está equilibrada, es baja o alta y sugiere qué añadir. Por ejemplo, si falta la aeróbica baja, propone más rodajes suaves para recuperarse. Etapa ya calcula zonas, pero no las agrupa por tipo de estímulo ni las compara con un objetivo.

**Cómo se calcula.**
- La fuente oficial no publica la fórmula. Garmin dice que la clasificación necesita **al menos 7 días** de datos, y que el ratio de carga usa el EPOC acumulado.
- Propuesta de mapeo sobre las zonas Coggan de Etapa: *aeróbica baja* = Z1–Z2; *aeróbica alta* = Z3–Z5 (umbral y VO2max, según Garmin); *anaeróbica* = Z6–Z7.
- Reparto por semana = tiempo en cada grupo / tiempo total en zona. Sugerir un objetivo tipo polarizado (≈80 % bajo / 20 % alto) es una referencia general de la literatura que **no se verificó en esta investigación**. Hay que tratarla como parámetro ajustable.
- Companion: el *Training Effect* aeróbico/anaeróbico por salida (0–5) de Garmin también usa el EPOC. Tampoco es público, así que sería una aproximación.

**Datos en Etapa.** Sí. `aggregateZonesForRides` y las zonas por salida ya existen. Solo se necesita el mapeo de zonas a grupos y una vista semanal.

**Esfuerzo:** M (agregación fácil, pero la UI en la vista de temporada tiene trabajo).

**Fuentes:**
- Garmin, manual MARQ Captain, *Training Load Focus* (la funcionalidad es la misma en otros modelos): https://www8.garmin.com/manuals/webhelp/GUID-FFD1507E-4334-4F3A-A927-C80BA10A9918/EN-US/GUID-C3205D96-DAB6-4C93-A225-5B8D7B5A5621.html
- Garmin, *Acute Load* (incluye la tabla de *load ratio*: bajo < 0,8; óptimo 0,8–1,4; alto 1,5–1,9; muy alto ≥ 2,0): https://www8.garmin.com/manuals/webhelp/GUID-25EFCCBC-D0EB-4E1B-AE9F-B4B900891C20/EN-US/GUID-AEDB0872-C5A1-4378-86D5-2239734B59E8.html

**Pantallazo (Garmin, manual MARQ Captain, *Training Load Focus*; la página incluye una encuesta y el menú del manual):**

![Training Load Focus de Garmin](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f2-training-load-focus-garmin.png)

**Pantallazo complementario (Garmin, *Acute Load*, con la tabla de ratio y de Training Effect):**

![Acute Load de Garmin](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f9-acute-load-garmin.png)

---

### 3. Comparación de subidas repetidas (esfuerzo vs. PR)

**Qué hace y por qué ayuda.** Strava permite comparar dos intentos del mismo segmento lado a lado sobre el mapa, con tiempo, velocidad, FC y potencia. También ofrece una lista de tus mejores intentos. Un ciclista de montaña ve si está mejorando en la misma subida y en qué parte pierde tiempo (por ejemplo, va más rápido en la mitad pero pierde al inicio, como señala un entrenador citado en las fuentes).

**Cómo se calcula (propuesta nuestra).**
- Detección de coincidencia: dos subidas son "la misma" si el inicio y el fin están a menos de X m (distancia Haversine, `haversineDistanceM` ya existe en `analytics.ts`) y la distancia de la subida difiere menos de un 5 %.
- Para cada intento: tiempo, W, W/kg, VAM, FC media y % del PR. Comparación por distancia: tiempo acumulado a cada 100 m frente al PR, para ver dónde se gana o se pierde.
- Diferencia con Strava: Strava usa su propia lógica de segmentos y permite comparar hasta 2 atletas (estándar) o 5 (Premium), según su soporte.

**Datos en Etapa.** Sí. `DetectedClimb` ya tiene `startIndex`, `endIndex`, `distanceKm`, `avgPowerW` y `avgWPerKg`, y los puntos tienen `lat`/`lon`. Falta la clave de coincidencia y guardar el historial de subidas.

**Esfuerzo:** M–L (la geometría y la coincidencia entre salidas tienen casos borde: GPS ruidoso, rutas distintas que comparten la subida).

**Fuentes:**
- Strava, *Effort Comparison on Strava*: https://support.strava.com/hc/en-us/articles/216918567-Effort-Comparison-on-Strava
- Strava, *My Segment Results*: https://support.strava.com/en-us/articles/15401900-my-segment-results
- Garmin, *Using ClimbPro* (el de Garmin solo funciona con cursos enviados al dispositivo): https://www8.garmin.com/manuals/webhelp/GUID-08ACA9FC-DEE6-4C8D-8A95-F62181C512E9/EN-US/GUID-EBAEC138-B55A-4730-8C10-DF21A40302A9.html

**Pantallazo (Strava, *Effort Comparison*, botón "Compare" de la página de un esfuerzo):**

![Comparación de esfuerzos de Strava](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f3-effort-comparison-strava.png)

---

### 4. Ritmo objetivo por subida (ClimbPro)

**Qué hace y por qué ayuda.** ClimbPro de Garmin muestra las subidas de un recorrido con su pendiente, desnivel y distancia, y ayuda a dosificar el esfuerzo en cada una. Etapa ya detecta subidas en salidas grabadas, pero no sugiere un objetivo para una salida futura.

**Cómo se calcula (propuesta nuestra, heurística).**
- Potencia objetivo = `%FTP(t) × FTP`, donde `t` es la duración estimada de la subida (`distancia / velocidad esperada según pendiente y W/kg`).
- Tabla `%FTP(t)` a partir del criterio de coaching habitual: más de 5 min → ~100–105 %; 20–60 min → ~95–100 %; más de 1 h → ~75–85 %. **Estos valores son heurísticos y no se verificaron en esta investigación.** Deben ajustarse con datos del usuario.
- Garmin dice que ClimbPro funciona con cursos enviados al dispositivo. Por eso aquí el dato de entrada sería el GPX de la ruta planificada.

**Datos en Etapa.** Parcial. Hay perfil de altitud y pendiente (`populatePointGrades`), FTP y peso en ajustes. Falta un flujo de "planificar ruta" (o usar un GPX cargado como plan).

**Esfuerzo:** M.

**Fuentes:**
- Garmin, *Using ClimbPro*: https://www8.garmin.com/manuals/webhelp/GUID-08ACA9FC-DEE6-4C8D-8A95-F62181C512E9/EN-US/GUID-EBAEC138-B55A-4730-8C10-DF21A40302A9.html
- Garmin blog, *Using ClimbPro to improve your climbing*: https://www.garmin.com/en-GB/blog/?p=7282

**Pantallazo (Garmin Edge, pantalla de ClimbPro con perfil de subidas y pendiente):**

![ClimbPro de Garmin](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f6-climbpro-garmin.png)

---

### 5. Estimación de VO2max

**Qué hace y por qué ayuda.** Garmin estima el VO2max en salidas en bici con potenciómetro y pulsómetro. Da una referencia de la capacidad aeróbica que se puede seguir en el tiempo. Su guía para una lectura fiable es: un test de 20 min con FC > 70 % de la máxima, potencia constante, terreno llano y sin rodar en grupo.

**Cómo se calcula.**
- Garmin **no publica el algoritmo**. Solo describe las condiciones de la estimación.
- Propuesta nuestra: ecuación de consumo de oxígeno en bici en estado estable de ACSM, `VO2 ≈ 10,8 × (W / kg) + 7` (ml/kg/min), aplicada a una potencia sostenida. **Ni la ecuación ni la elección de la duración (20 min o 5 min) se verificaron en las fuentes de esta búsqueda.** Antes de mostrar un número hay que validarlo contra un test de laboratorio.
- Filtro: solo mostrar la estimación si la salida cumple las condiciones de Garmin (FC > 70 % FC máx., potencia estable, sin mucha variación).

**Datos en Etapa.** Sí, con potenciómetro (potencia, FC y peso). Falta el filtro de calidad de la salida y el historial.

**Esfuerzo:** S para la fórmula; M para validarla y presentarla con su margen de error. Es la función con más riesgo de dar un número engañoso, así que conviene ponerla al final de la lista.

**Fuentes:**
- Garmin, *Tips for Cycling VO2 Max. Estimates*: https://www8.garmin.com/manuals/webhelp/GUID-0E629F64-4ADF-459F-8A85-1E28685E4ED4/EN-US/GUID-69FFE8B8-E6A6-4D94-868C-04F0DEC59107.html

**Pantallazo (Garmin, consejos para la estimación de VO2max en bici; la página es de texto):**

![VO2max de Garmin](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f5-vo2max-garmin.png)

---

### 6. Readiness y tiempo de recuperación

**Qué hace y por qué ayuda.** *Training Readiness* de Garmin da una puntuación de 1 a 100 con una frase corta ("Prime", "High", "Moderate", "Low", "Poor"). El *tiempo de recuperación* es una cuenta atrás hasta que es recomendable otro entrenamiento intenso. Responde a "¿hoy puedo hacer intervalos?", que el PMC no contesta porque solo muestra carga.

**Cómo se calcula.**
- Garmin dice que el readiness usa seis entradas: puntuación de sueño de la noche anterior, tiempo de recuperación, estado de VFC (HRV), carga aguda, historial de sueño de tres noches y estrés de tres días. Se recalcula durante el día.
- Bandas (de la página oficial): 95–100 Prime; 75–94 High; 50–74 Moderate; 25–49 Low; 1–24 Poor.
- **Los pesos y la fórmula no son públicos.** Por eso no se puede reproducir fielmente.
- Propuesta aproximada solo con datos de Etapa: tiempo de recuperación ≈ función del TSS de las últimas 48–72 h y de la intensidad. Sería una aproximación de la carga, no del estado fisiológico.

**Datos en Etapa.** No. Etapa no lee sueño ni VFC. Los archivos `.fit` pueden contener mensajes de VFC en algunos dispositivos, pero no se verificó con archivos reales. Habría que comprobarlo antes de planear la función.

**Esfuerzo:** L. Requiere importar datos de sueño y VFC desde otra fuente (Garmin Connect, Strava no los da) o depender de un mensaje de VFC que quizá no exista.

**Fuentes:**
- Garmin, *Training Readiness*: https://www8.garmin.com/manuals/webhelp/GUID-31D23DBB-57C2-4DF7-A0C9-8D1A00AB4BE7/EN-US/GUID-C21BE0C8-A08E-4DA1-B6C6-2E0E2DDDB372.html
- Garmin, *Acute Load* (recuperación y estado de entrenamiento; ver la fuente de la función 2): https://www8.garmin.com/manuals/webhelp/GUID-25EFCCBC-D0EB-4E1B-AE9F-B4B900891C20/EN-US/GUID-AEDB0872-C5A1-4378-86D5-2239734B59E8.html

**Pantallazo (Garmin, *Training Readiness*, factores y bandas de puntuación):**

![Training Readiness de Garmin](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f4-training-readiness-garmin.png)

---

### 7. Esfuerzo relativo por zonas de FC (*Relative Effort*)

**Qué hace y por qué ayuda.** Strava asigna a cada actividad un valor de esfuerzo a partir del tiempo en zonas de FC, con coeficientes mayores para las zonas altas. Sirve para comparar salidas sin potenciómetro.

**Cómo se calcula.** Según el soporte de Strava y su artículo de ingeniería de 2018, el tiempo en cada zona de FC se pondera con un coeficiente creciente. Los coeficientes exactos no aparecieron en las fuentes consultadas. Strava también advierte que el calor, la deshidratación, la cafeína y el estrés suben la FC y, con ello, el esfuerzo.

**Datos en Etapa.** Ya existe en parte: el TSS tiene respaldo por FC y hay zonas de FC Z1–Z5. La diferencia es que Strava lo muestra como un valor por actividad en la lista. Es un ajuste pequeño, no una función nueva.

**Esfuerzo:** S.

**Fuentes:**
- Strava, *What is Relative Effort on Strava*: https://support.strava.com/en-us/articles/15401794-what-is-relative-effort-on-strava
- Strava, *Fitness & Freshness* (usa Relative Effort y Training Load): https://support.strava.com/en-us/articles/15402032-fitness-freshness

**Pantallazo (Strava, *Relative Effort*, gráfico de la página de ayuda):**

![Relative Effort de Strava](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f7-relative-effort-strava.png)

**Pantallazo de referencia (Strava, *Fitness & Freshness*, ya cubierto por el PMC de Etapa):**

![Fitness & Freshness de Strava](/Users/marlonr/Documents/Ciclismo/research/features/strava-garmin-wahoo/f8-fitness-freshness-strava.png)

---

## Notas sobre fuentes y limitaciones

- **Garmin:** las capturas vienen de los manuales de MARQ Captain (y de la página de *Acute Load*). Las funciones son las mismas en otros modelos, pero el texto puede variar por dispositivo.
- **Wahoo:** la página de soporte de 4DP bloqueó la captura (Cloudflare). Se usó el blog oficial y la página SYSTM. Las afirmaciones sobre precisión de 4DP son de marketing, sin validación independiente.
- **Strava:** el pantallazo de *Effort Comparison* es la imagen de la página de soporte y es pequeño (640 px); se conserva porque es la fuente oficial.
- **Fórmulas no públicas:** Garmin (EPOC, readiness, VO2max) y Wahoo (4DP) no publican sus algoritmos. Todo lo marcado como "propuesta nuestra" es una aproximación que debe validarse con datos reales antes de presentarla como métrica.
- **No se encontró** una reseña reciente de DC Rainmaker sobre *Training Readiness* en la búsqueda. Lo que se citó de DC Rainmaker es secundario.

## Capturas en esta carpeta

| Archivo | Fuente |
|---|---|
| `f1-4dp-wahoo.png` | https://www.wahoofitness.com/systm |
| `f2-training-load-focus-garmin.png` | https://www8.garmin.com/manuals/webhelp/GUID-FFD1507E-4334-4F3A-A927-C80BA10A9918/EN-US/GUID-C3205D96-DAB6-4C93-A225-5B8D7B5A5621.html |
| `f3-effort-comparison-strava.png` | https://support.strava.com/hc/en-us/articles/216918567-Effort-Comparison-on-Strava |
| `f4-training-readiness-garmin.png` | https://www8.garmin.com/manuals/webhelp/GUID-31D23DBB-57C2-4DF7-A0C9-8D1A00AB4BE7/EN-US/GUID-C21BE0C8-A08E-4DA1-B6C6-2E0E2DDDB372.html |
| `f5-vo2max-garmin.png` | https://www8.garmin.com/manuals/webhelp/GUID-0E629F64-4ADF-459F-8A85-1E28685E4ED4/EN-US/GUID-69FFE8B8-E6A6-4D94-868C-04F0DEC59107.html |
| `f6-climbpro-garmin.png` | https://www8.garmin.com/manuals/webhelp/GUID-08ACA9FC-DEE6-4C8D-8A95-F62181C512E9/EN-US/GUID-EBAEC138-B55A-4730-8C10-DF21A40302A9.html |
| `f7-relative-effort-strava.png` | https://support.strava.com/en-us/articles/15401794-what-is-relative-effort-on-strava |
| `f8-fitness-freshness-strava.png` | https://support.strava.com/en-us/articles/15402032-fitness-freshness |
| `f9-acute-load-garmin.png` | https://www8.garmin.com/manuals/webhelp/GUID-25EFCCBC-D0EB-4E1B-AE9F-B4B900891C20/EN-US/GUID-AEDB0872-C5A1-4378-86D5-2239734B59E8.html |
