# Investigación de producto: funciones de entrenamiento de TrainingPeaks y WKO5 para Etapa

Investigación solo de lectura. No se modificó código de la app ni se hizo ningún commit.

## Qué ya tiene Etapa (verificado en `src/`)

| Función de TrainingPeaks / WKO5 | Estado en Etapa | Dónde está |
|---|---|---|
| PMC con CTL / ATL / TSB (42 y 7 días) | **Existe** | `src/lib/analytics.ts` (`computeFitnessTrend`), `src/lib/seasonAnalytics.ts` |
| Zonas de forma (Riesgo, Óptimo, Gris, Fresco, Transición) | **Existe** | `FORM_ZONES` en `seasonAnalytics.ts` |
| Exportación de entrenamientos a `.zwo` y JSON | **Existe** | `exportWorkoutToZwo`, `exportWorkoutToJson` en `src/lib/workoutStorage.ts` |
| Constructor de entrenamientos por intervalos | **Existe** | `WorkoutBuilderView.tsx`, `workoutStorage.ts` |
| Desacoplamiento potencia/FC (deriva) | **Existe** | `DecouplingStats` en `src/lib/rideInsights.ts` |
| Esfuerzos pico fijos (5 s, 1 min, 5 min, 20 min) | **Parcial** | `computePeakEfforts` en `src/lib/analytics.ts` |
| Récords de temporada (etapa más larga, mayor desnivel…) | **Parcial** (no por duración de potencia) | `buildSeasonRecords` en `seasonAnalytics.ts` |
| Curva potencia-duración continua (MMP) | **No existe** | — |
| Comparativa con los últimos 90 días | **No existe** | — |
| Entrenamientos planificados y cumplimiento | **No existe** (solo hay plantillas en la biblioteca) | — |
| Plan anual / CTL objetivo / rampa objetivo | **No existe** | — |
| Modelo PD: mFTP, FRC, Pmax, TTE | **No existe** (FTP manual en `AthleteSettings`) | — |

## Resumen de prioridades

Ordenadas por impacto/esfuerzo (mayor impacto y menor esfuerzo primero).

| # | Función | Impacto | Esfuerzo | Datos de Etapa ya disponibles |
|---|---|---|---|---|
| 1 | Overlay del entrenamiento estructurado sobre la telemetría de potencia | Alto | **S–M** | Entrenamientos por intervalos + telemetría sincronizada |
| 2 | Récords por duración (estilo Peak Performances) con medalla de año y de histórico | Medio | **S** | Puntos de potencia por segundo, `SeasonRecord` |
| 3 | Curva MMP (mejor potencia por duración) y comparativa con 90 días | Alto | **M** | Puntos de potencia por segundo, histórico de salidas |
| 4 | Plan anual: CTL objetivo hacia un evento con semáforo de rampa | Alto | **M** | PMC diario (CTL/ATL), TSS por salida |
| 5 | Cumplimiento planificado vs. realizado (código de colores) | Alto | **L** | Constructor de entrenamientos + calendario de temporada |
| 6 | Modelo de potencia-duración: mFTP, FRC, Pmax y TTE | Alto | **L** | MMP (depende de la función 3) |

---

## 1. Overlay del entrenamiento estructurado sobre la telemetría

**Qué hace:** dibuja los bloques planificados (zonas o vatios objetivo por tramo) como fondo del gráfico de potencia de la salida real, de modo que se ve de un vistazo si el atleta cumplió cada intervalo.

**Por qué ayuda a entrenar mejor:** convierte el análisis de "¿cómo fue la salida?" en "¿hice lo que planeé, y en qué tramo me desvié?". Sirve para corregir la ejecución en la siguiente sesión.

**Cálculo:** para cada paso del entrenamiento se toma el objetivo `[t_inicio, t_fin, P_objetivo]` (en % de FTP, convertido a W con `pctToAbsoluteTarget`) y se compara con la potencia real. Desviación media por tramo = media(P_real − P_objetivo) / P_objetivo. Cumplimiento = porcentaje de segundos dentro de ±5 % del objetivo.

**Qué ya tiene Etapa:** `flattenWorkoutSteps` y `computeStepDurationSec` ya producen la secuencia de pasos con duraciones; `pctToAbsoluteTarget` convierte a vatios; la telemetría de potencia ya está sincronizada con el gráfico. Falta solo asociar una salida importada con un entrenamiento guardado.

**Esfuerzo:** S–M.

**Fuente:** https://trainingpeaks.com/blog/stay-on-track-with-the-new-structured-workout-overlay

**Pantallazo oficial (TrainingPeaks, imagen de la publicación):**

![Overlay de entrenamiento estructurado: bloques planificados frente a la potencia real](/Users/marlonr/Documents/Ciclismo/research/features/trainingpeaks/capturas/overlay-entrenamiento-estructurado.jpg)

---

## 2. Récords por duración (Peak Performances)

**Qué hace:** para cada duración (5 s, 1 min, 5 min, 20 min, 60 min…), muestra el mejor valor del año en curso (medalla redonda) y el mejor histórico (estrella). Marca cuándo se superó un récord.

**Por qué ayuda a entrenar mejor:** da un objetivo medible y una motivación concreta. Detecta de forma rápida la mejora de potencia en una duración concreta.

**Cálculo:** para cada duración `d` de una lista fija, se calcula la media móvil máxima de potencia en la salida (ventana de `d` segundos) y se toma el máximo por salida. El récord anual filtra por `año(fecha) = año actual`. TrainingPeaks guarda solo el pico más alto por duración en cada salida.

**Qué ya tiene Etapa:** `computePeakEfforts` calcula los cuatro picos fijos, y `buildSeasonRecords` ya guarda récords de temporada en `SeasonRecord`. Falta generalizar la duración y añadir el criterio de año frente a histórico.

**Esfuerzo:** S.

**Fuentes:** https://www.trainingpeaks.com/learn/articles/peak-performances · https://help.trainingpeaks.com/hc/en-us/articles/115000360171

**Pantallazo oficial (vista móvil de Analytics → Peak Performances):**

![Peak Performances: lista de mejores potencias con medallas de año e histórico](/Users/marlonr/Documents/Ciclismo/research/features/trainingpeaks/capturas/peaks-all-time.png)

---

## 3. Curva de potencia-duración (MMP) con comparativa de 90 días

**Qué hace:** dibuja, para una salida o para un periodo, la mejor potencia media posible en cada duración (de 1 s a varias horas). Superpone la curva de la salida con la de los últimos 90 días. Donde la curva de la salida queda por debajo, hay margen de mejora; donde la supera, hubo récord.

**Por qué ayuda a entrenar mejor:** muestra qué duraciones están mejorando y cuáles están estancadas, y ayuda a elegir si el próximo bloque debe ser de VO2max, umbral o resistencia.

**Cálculo:** para cada duración `d` se calcula `MMP(d) = max_t [ (1/d) · Σ P(t … t+d−1) ]`. Con sumas acumuladas (prefix sums) cada duración se resuelve en O(N). Usar unas 60 duraciones en escala logarítmica da un coste de O(60·N) y es suficiente para la UI.

**Qué ya tiene Etapa:** muestras de potencia por segundo en las salidas importadas y almacenamiento local en IndexedDB. Falta el cálculo de la curva, la selección de periodo y la gráfica.

**Esfuerzo:** M.

**Fuentes:** https://www.trainingpeaks.com/coach-blog/all-about-the-mean-max-power-curve/ · https://help.trainingpeaks.com/hc/en-us/articles/39623285599245-Peak-Power-MMP-in-Analyze-360

**Pantallazo oficial (TrainingPeaks Analyze 360: "This Ride" frente a "Last 90 Days"):**

![Curva MMP: salida frente a los últimos 90 días](/Users/marlonr/Documents/Ciclismo/research/features/trainingpeaks/capturas/mmp-uso-entrenamiento.png)

---

## 4. Plan anual: CTL objetivo hacia un evento

**Qué hace:** el atleta indica la fecha de su evento A y un CTL objetivo. La app calcula el TSS medio semanal necesario para llegar a ese CTL en la fecha, y avisa si la rampa propuesta supera el límite recomendado.

**Por qué ayuda a entrenar mejor:** permite planificar la carga de forma realista, en lugar de adivinarla. Evita subir el CTL demasiado rápido, que lleva a sobreentrenamiento.

**Cálculo (verificado a partir de las fórmulas del PMC de Etapa):** el PMC usa `CTL_t = CTL_{t−1} + (TSS_t − CTL_{t−1})/42`, que se puede escribir como `CTL_t = a·CTL_{t−1} + TSS_t/42` con `a = 41/42`. Si se supone un TSS diario constante `x` durante `N` días, se obtiene:

`x = (CTL_objetivo − a^N · CTL_0) / (1 − a^N)`

Ejemplo calculado: CTL actual 50, objetivo 80 en 42 días → `a^42 ≈ 0,364` → `x ≈ 97 TSS/día` → **≈ 680 TSS/semana**.

Semáforo de rampa (orientativo, de la guía de TrainingPeaks): se mide el incremento de CTL en 7 días. Límites orientativos: CTL ≤ 45 → ≤ 3/semana; 45–70 → ≤ 4; > 70 → ≤ 5. Por encima de esos valores el riesgo es moderado (6–8) o alto (≥ 9).

**Qué ya tiene Etapa:** el PMC diario (CTL/ATL/TSB) con las constantes 42 y 7, y las zonas de forma. Falta el modelo de plan, la fecha del evento y el semáforo.

**Esfuerzo:** M.

**Fuentes:** https://www.trainingpeaks.com/learn/articles/the-comprehensive-guide-to-creating-an-annual-training-plan/ · https://help.trainingpeaks.com/hc/en-us/articles/224662768-Annual-Training-Plan-Methodologies · límites de rampa: https://www.trainingpeaks.com/blog/understanding-trainingpeaks-ramp-rate-for-better-coaching/ (guía orientativa, no un límite oficial)

**Pantallazo oficial (asistente "Create an Annual Training Plan": metodología TSS, CTL inicial y TSS anual):**

![Asistente de plan anual de TrainingPeaks con metodología TSS y CTL inicial](/Users/marlonr/Documents/Ciclismo/research/features/trainingpeaks/capturas/atp-metodologia.png)

---

## 5. Cumplimiento planificado vs. realizado

**Qué hace:** en el calendario, compara cada entrenamiento planificado con la salida real que lo cubre y le asigna un color. Verde: dentro del ±20 %. Amarillo: 50–79 % o 121–150 %. Naranja: fuera de esos rangos. Rojo: no realizado. Gris: salida no planificada.

**Por qué ayuda a entrenar mejor:** el atleta ve de un vistazo si la semana se cumplió. Un coach puede ajustar la carga sin revisar cada archivo.

**Cálculo:** la métrica de comparación es TSS (por defecto), luego duración y distancia. Compliance = `real / planificado`. Color según el rango anterior.

**Qué ya tiene Etapa:** el calendario de temporada (estilo intervals.icu) y el constructor de entrenamientos, con cálculo de TSS por entrenamiento (`computeWorkoutMetrics`). Falta persistir entrenamientos planificados con fecha y asociarlos a salidas importadas.

**Esfuerzo:** L (modelo de datos de planificación, asociación por fecha/tipo y UI de calendario).

**Fuente:** https://help.trainingpeaks.com/hc/en-us/articles/204861204 (la página del centro de ayuda está protegida por Cloudflare y no se pudo capturar; la descripción de los rangos proviene de los resultados de búsqueda de esa página).

**Pantallazo oficial (calendario de TrainingPeaks con entrenamientos en verde, naranja y rojo):**

![Calendario de TrainingPeaks con cumplimiento por colores](/Users/marlonr/Documents/Ciclismo/research/features/trainingpeaks/capturas/calendario-compliance.jpg)

---

## 6. Modelo de potencia-duración: mFTP, FRC, Pmax y TTE

**Qué hace:** a partir de la curva MMP de los últimos 90 días, estima tres valores y uno derivado:
- **mFTP** (FTP modelada): potencia sostenible en umbral, según TrainingPeaks.
- **FRC** (capacidad de reserva funcional): trabajo por encima del umbral que se puede hacer antes de bajar a mFTP.
- **Pmax**: potencia máxima neuromuscular.
- **TTE** (tiempo hasta el agotamiento): duración máxima que se puede mantener a mFTP.

**Por qué ayuda a entrenar mejor:** sustituye un test de FTP por un valor que se actualiza solo con los datos normales de entrenamiento, y separa potencia sostenible, capacidad de reserva y potencia explosiva para elegir mejor el tipo de entrenamiento.

**Cálculo:** TrainingPeaks no publica el algoritmo exacto de WKO4/WKO5 (según foros de usuarios). Como alternativa abierta y documentada, se puede usar el modelo de potencia crítica: `W = CP·t + W′`, con `W = P·t` en los esfuerzos de 3 a 20 min de la curva MMP, por regresión lineal. Entonces `CP` ≈ mFTP y `W′` ≈ FRC. Pmax se aproxima con el máximo de la curva a 5–15 s. Esta es una aproximación, no la fórmula de TrainingPeaks; hay que indicarlo en la UI.

**Qué ya tiene Etapa:** el FTP manual (`ftpWatts`) y los picos fijos. Depende de la función 3 para tener la curva MMP.

**Esfuerzo:** L (ajuste del modelo, validación con datos reales y explicación clara al usuario).

**Fuentes:** https://www.trainingpeaks.com/coach-blog/power-duration-curve-modeled-power/ · https://trainingpeaks.com/blog/introduction-of-the-new-time-to-exhaustion-metric-in-wko4/ · producto WKO5: https://www.trainingpeaks.com/products/wko5/ (la documentación técnica de WKO5 no se pudo verificar; las referencias a foros de TrainerRoad son fuentes secundarias).

**Pantallazo:** no hay una captura oficial del modelo PD. Las imágenes de la página de TrainingPeaks sobre el modelo son ilustrativas (una foto y un gráfico genérico), así que no se incluyen. El pantallazo de la función 3 (curva MMP) es la base visual de este modelo.

---

## Descartadas o de menor prioridad

- **Comentarios entrenador-atleta:** requieren backend y cuentas. Etapa es local-first (IndexedDB), así que no encaja sin cambiar la arquitectura.
- **Exportación a `.zwo`:** ya existe. Exportar a `.erg` o `.mrc` sería de esfuerzo S, pero no encontré una fuente oficial de TrainingPeaks que lo confirme, así que no se incluye en el top.
- **Mapa de calor de volumen por zonas / distribución polarizada:** no se encontró una fuente de TrainingPeaks que lo describa en las búsquedas hechas.

## Capturas guardadas

Todas están en `/Users/marlonr/Documents/Ciclismo/research/features/trainingpeaks/capturas/`:

- `overlay-entrenamiento-estructurado.jpg`: imagen oficial de TrainingPeaks.
- `peaks-all-time.png`: imagen oficial de la página de Peak Performances.
- `mmp-uso-entrenamiento.png`: imagen oficial de la publicación de MMP.
- `atp-metodologia.png`: imagen oficial del asistente de plan anual.
- `calendario-compliance.jpg`: imagen oficial del calendario de TrainingPeaks.

La captura directa de `help.trainingpeaks.com` no fue posible por Cloudflare. Se usaron imágenes oficiales de `wpassets.trainingpeaks.com`, que son las mismas que aparecen en las páginas públicas de TrainingPeaks.

## Notas de verificación

- Las fórmulas de la función 4 se comprobaron contra el código de `computeFitnessTrend` (constantes 42 y 7).
- Los límites de rampa son orientativos, según una guía de blog, no un límite oficial.
- El modelo PD de WKO5 no tiene documentación pública verificada. La función 6 usa un modelo abierto y debe presentarse como aproximación.

---

# Adaptación sin potenciómetro (frecuencia cardíaca)

Asumo que "potencia cardíaca" significa **frecuencia cardíaca (FC)**. Etapa ya tiene hrTSS (`computeHrTss`, con LTHR), zonas de FC Z1–Z5 y bases de FC en los entrenamientos (`getActiveHrBasis`), así que casi todo es viable.

**Límites que hay que explicar en la UI:**
- La FC responde con retraso de 30–60 s. No sirve para esfuerzos de 5 s; las curvas útiles empiezan hacia 5–10 min.
- Deriva con calor, altitud, fatiga, cafeína y sueño. Un mismo esfuerzo puede dar más FC en distinto día.
- hrTSS es una aproximación menos precisa que TSS con potencia. Conviene calibrarlo con el LTHR real.

| # | Función original | Versión con FC | Esfuerzo | Datos de Etapa |
|---|---|---|---|---|
| 1 | Overlay de intervalos sobre potencia | Bandas de zona FC objetivo (o % de LTHR) sobre la curva de FC, con desfase de 30–60 s, y % de tiempo dentro de la zona | **S–M** | Entrenamientos con base FC (`getActiveHrBasis`), zonas FC |
| 2 | Récords por duración | **Récords de tiempo por distancia** (10, 20, 40 km…) a partir de parciales GPS, y mejor velocidad sostenida a FC ≥ 85 % LTHR | **S** | Parciales cada 5 km (`computeSplits`), telemetría de FC |
| 3 | Curva MMP con 90 días | **Ritmo a FC estable**: velocidad mediana por banda de FC (±3 lpm, bloques ≥ 2 min), comparando los últimos 90 días con la salida actual. Mejora = misma FC a más velocidad | **M** | Velocidad y FC por segundo |
| 4 | Plan anual con CTL objetivo | Igual, usando hrTSS. Hay que avisar de que la precisión es menor y ajustar el LTHR | **M** | PMC con hrTSS ya existente |
| 5 | Cumplimiento planificado vs realizado | Cumplimiento por **tiempo en zona FC objetivo** y duración, además de TSS | **L** | Mismos datos que la función 5 original |
| 6 | Modelo PD (mFTP, FRC, Pmax, TTE) | **Estimación automática de LTHR**: FC media del mejor bloque sostenido de 20–30 min del último periodo, propuesta como actualización de ajustes. El modelo PD no aplica bien a la FC | **M** | `lthrBpm` en ajustes, zonas FC |

**Función extra recomendada: Eficiencia aeróbica (EF).**
- **Qué hace:** sigue la relación velocidad/FC en salidas de ritmo suave y estable. Si la EF sube con el tiempo, mejora la base aeróbica.
- **Cálculo:** `EF = velocidad media (m/min) / FC media`, solo en tramos de ≥ 20 min con FC < 80 % LTHR, con tendencia en 8–12 semanas. Desacoplamiento y EF pueden mostrarse juntos.
- **Qué ya tiene Etapa:** el desacoplamiento potencia/FC (`DecouplingStats`) y la tendencia del PMC. Falta la EF y su tendencia.
- **Esfuerzo:** S–M.

**Qué no se traslada:** la curva MMP de potencia y el modelo mFTP/FRC/Pmax/TTE dependen de potencia y no tienen equivalente fiable con FC. El reemplazo es el ritmo a FC estable y la estimación de LTHR.

**Prioridad revisada sin potenciómetro:** 2 → 1 → 3 → 6 → 4 → 5, con la EF como extra de bajo esfuerzo.
