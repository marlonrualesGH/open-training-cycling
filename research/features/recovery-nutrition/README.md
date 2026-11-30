# Etapa — Recuperación, bienestar y alimentación para el entrenamiento

Investigación de producto (sin cambios en el código de la app). Compara lo que Etapa ya calcula con lo que ofrecen Whoop, Oura, HRV4Training, intervals.icu y TrainingPeaks en recuperación y nutrición, y propone funciones priorizadas por impacto/esfuerzo.

## Qué ya tiene Etapa (confirmado en el código)

| Dato / cálculo | Dónde | Observación |
|---|---|---|
| TSS por salida (potencia o respaldo por FC) | `src/lib/analytics.ts` (cálculo ~l. 403–410; `computeHrTss` l. 244) | Base de todo lo que sigue |
| Carga diaria acumulada (`tssByDay`) y CTL/ATL/TSB | `src/lib/analytics.ts:922` (`computeFitnessTrend`) | Ya existe la serie diaria que necesita la monotonía |
| Zonas de forma (Riesgo, Óptimo, Zona gris, Fresco, Transición) | `src/lib/seasonAnalytics.ts:192` (`FORM_ZONES`) | Ya hay semáforo de TSB |
| Trabajo en kJ (solo con potenciómetro) | `src/lib/rideInsights.ts:1198–1209` → `workKj` | Mostrado en `RideHero.tsx:346` |
| Calorías de la salida (kcal, del archivo) | `src/types/ride.ts:43` (`caloriesKcal`) | Mostrado en `RideHero.tsx:342` |
| FC en reposo y peso | `src/types/ride.ts:72–74` (`restingHrBpm`, `weightKg`) | **Un solo valor fijo**, no una serie diaria |
| Desacoplamiento aeróbico (deriva potencia/FC) | `src/lib/rideInsights.ts:891` | Indicador de fatiga por salida |

**Lo que no existe:** registro diario de bienestar (sueño, HRV, fatiga, dolor, ánimo), RPE por sesión, readiness/recovery, carbohidratos por hora, plan de alimentación, y alertas de sobreentrenamiento. Tampoco hay ninguna serie temporal de peso o de FC en reposo.

## Resumen priorizado

| # | Función | Impacto | Esfuerzo | Datos nuevos del usuario |
|---|---|---|---|---|
| 1 | Monotonía y strain de Foster | Alto | **S** | No |
| 2 | Alertas de sobreentrenamiento | Alto | **S** (tras #1) | No |
| 3 | kJ → carbohidratos por hora en la salida | Medio-alto | **S** | No (opcional: peso) |
| 4 | sRPE como carga alternativa | Alto | **S–M** | RPE por salida |
| 5 | Registro diario de bienestar | Alto (habilita 6 y 7) | **M** | Sí: sueño, FC reposo, HRV, fatiga, peso |
| 6 | Plan de alimentación según carga | Medio | **M** | Peso (serie diaria) |
| 7 | Readiness / recovery score | Alto | **L** | Sí: 2–4 semanas de HRV/FC reposo/sueño |

Orden: primero lo que se calcula con datos que Etapa ya tiene (1–3), luego lo que requiere captura del usuario (4–5), y al final lo que depende de historial largo (6–7).

---

## 1. Monotonía y strain de Foster (Esfuerzo S)

**Qué hace y por qué ayuda.** Mide cuán repetitiva es la carga de la semana. Dos semanas con el mismo TSS total no son iguales: si todo el volumen cae en días casi idénticos, el riesgo de fatiga acumulada sube. Permite distinguir "mucha carga bien distribuida" de "mucha carga monótona".

**Cálculo (Foster 1998; definiciones en la tabla de referencia):**

- Carga diaria `c_d` = TSS de cada día (incluye días de descanso con valor 0).
- **Monotonía** = media(c_d de los últimos 7 días) / desviación estándar(c_d de los últimos 7 días).
- **Strain** = carga semanal total × monotonía.

Advertencia: Foster definió el método con sRPE (ver #4). Usar TSS es una adaptación; conviene dejarlo rotulado como "monotonía sobre TSS".

**Datos en Etapa:** ya existen. `computeFitnessTrend` (`src/lib/analytics.ts:922`) construye `tssByDay`. Solo falta una función que tome los últimos 7 días.

**Pantallazo:** tabla de variables de la fuente (monotonía, strain, A:C).

![Tabla 1 del artículo: definiciones de monotonía, strain y ratio agudo:crónico](/Users/marlonr/Documents/Ciclismo/research/features/recovery-nutrition/foster-table-pmc.png)

*Fuente: Biol Sport 2023;40(4):1107–1115, Tabla 1. https://pmc.ncbi.nlm.nih.gov/articles/PMC10588585/table/t0001/ (captura de la página pública de PMC).*

---

## 2. Alertas de sobreentrenamiento (Esfuerzo S, después de #1)

**Qué hace y por qué ayuda.** Muestra un aviso en la vista de temporada cuando varias señales se combinan: monotonía alta, un ratio de carga aguda/crónica elevado, o TSB muy negativo durante varios días. Convierte los números de la gráfica de forma en una acción concreta ("baja la intensidad esta semana").

**Cálculo propuesto:**

- **ACWR** (ratio agudo:crónico) = carga de la última semana / media semanal de las últimas 4 semanas (definición de la tabla de la fuente).
- Alerta si monotonía > 2,0 **y/o** ACWR > 1,5 **y/o** TSB en zona "Riesgo" durante 3+ días consecutivos.

**Umbrales — no verificados:** el umbral de monotonía 2,0 aparece en una fuente de coaching, no en el artículo primario que revisé. El 1,5 para ACWR es habitual pero tampoco lo confirmé aquí. Deben tratarse como valores iniciales a validar con datos del propio usuario. Además, uno de los artículos revisados invierte la interpretación de la monotonía (dice que valores cercanos a 1 significan más variabilidad), lo que sugiere un error en esa fuente.

**Datos en Etapa:** TSB ya está, y las zonas de forma existen en `FORM_ZONES` (`src/lib/seasonAnalytics.ts:192`). Las alertas solo necesitan #1 más un cálculo de ACWR.

**Pantallazo:** vista de forma de intervals.icu, con la leyenda de zonas (Riesgo / Óptimo / Zona gris) que Etapa ya replica.

![Track de intervals.icu: gráfica de forma con zona de riesgo](/Users/marlonr/Documents/Ciclismo/research/features/recovery-nutrition/intervals-track.png)

*Fuente: https://www.intervals.icu/features/track/ (captura pública).*

---

## 3. kJ → carbohidratos por hora en la salida (Esfuerzo S)

**Qué hace y por qué ayuda.** Convierte el gasto energético de la salida en gramos de carbohidrato por hora, para planear la recarga durante el ride. Es el dato que más se consulta antes de una salida larga o de intervalos intensos.

**Cálculo (aproximación de uso común, no un modelo de laboratorio):**

- kJ ≈ kcal (aproximación habitual en ciclismo).
- Carbohidrato (g/h) = kJ/h × 0,40–0,50 ÷ 4 (usar 0,45 como valor medio).
- Ejemplo: 500 kJ/h × 0,45 ÷ 4 ≈ **56 g/h**. Esto coincide con el ejemplo de la fuente (400–500 kJ/h → 50–60 g/h).
- Referencia de objetivo general citada en las fuentes: 60 g/h, subiendo a 90 g/h en salidas largas o intensas.

**Limitaciones:** el cálculo no considera eficiencia mecánica, condición física ni tolerancia digestiva. TrainingPeaks explica que el gasto de los wearables suele basarse en peso, intensidad y una tasa metabólica genérica, lo que es una estimación, no una medición.

**Datos en Etapa:** `workKj` existe (con potenciómetro) y `caloriesKcal` existe (desde el archivo). Se puede agregar un campo "g CHO/h" en la vista de la salida (`RideHero.tsx`) sin datos nuevos.

**Pantallazo:** TrainingPeaks, artículo de Fueling Insights. Muestra cómo describen el gasto basado en wearable y por qué un "X g/hora" genérico no basta.

![TrainingPeaks: Fueling Insights, texto sobre gasto calórico de wearables y kJ](/Users/marlonr/Documents/Ciclismo/research/features/recovery-nutrition/trainingpeaks-fueling-body.png)

*Fuente: https://www.trainingpeaks.com/coach-blog/introducing-fueling-insights/ (captura pública; hay un banner de cookies sobre el texto).*

---

## 4. sRPE como carga alternativa (Esfuerzo S–M)

**Qué hace y por qué ayuda.** Permite cuantificar la carga de una salida sin potenciómetro ni FC fiable: el atleta califica el esfuerzo global (0–10, escala CR-10) unos 30 minutos después de terminar. Es útil para salidas en grupo, bicicleta sin medidor o días de sensación de fatiga distinta a la que marcan los números.

**Cálculo (Foster et al. 2001):**

- **Carga de sesión (UA)** = sRPE × duración en minutos.
- Ejemplo: RPE 6 × 90 min = **540 UA**.
- Esta carga alimenta directamente #1 (monotonía) y #2 (alertas).

**Datos en Etapa:** no existe campo de RPE. Hace falta un campo opcional en la salida (un control de 0–10 tras la carga del archivo). Si no se llena, se usa TSS como hoy. Se puede combinar: TSS si hay potencia, sRPE si no.

**Pantallazo:** intervals.icu muestra "RPE 7" en las tarjetas de entrenamiento del calendario, junto a la carga y la FC; es el mismo patrón que Etapa necesita.

![intervals.icu: página de bienestar con campos y tarjetas de entrenamiento con RPE](/Users/marlonr/Documents/Ciclismo/research/features/recovery-nutrition/intervals-wellness.png)

*Fuente: https://www.intervals.icu/features/wellness/ (captura pública; el diálogo "Displayed Fields" muestra peso, FC en reposo, sueño y otros campos).*

---

## 5. Registro diario de bienestar (Esfuerzo M)

**Qué hace y por qué ayuda.** Es la base para casi todo lo de recuperación. Una fila por día con: sueño (horas y calidad 1–5), FC en reposo, HRV, fatiga percibida (1–5), dolor muscular, ánimo y peso. Con una serie diaria, las tendencias (no un valor puntual) indican si el cuerpo responde a la carga.

**Cálculo:** no requiere fórmula. Se calcula la desviación de cada valor frente a una línea base móvil (p. ej., mediana de 28 días). Un dato aislado no dice nada; la desviación sostenida sí.

**Datos en Etapa:** `restingHrBpm` y `weightKg` son valores fijos en `AthleteSettings` (`src/types/ride.ts:70–82`). Hay que crear una tabla nueva de bienestar en IndexedDB, siguiendo el patrón de `src/lib/storage.ts`. La importación automática no es necesaria para una primera versión.

**Notas:**
- Whoop y Oura obtienen estos datos sin esfuerzo del usuario, pero el registro manual cubre a quien no tiene un wearable.
- Si el usuario tiene Garmin o Polar, la FC en reposo y el HRV pueden llegar por archivo. No verifiqué en esta investigación si los archivos `.fit` de esos dispositivos incluyen HRV; hay que comprobarlo con `parseFit.ts` y con archivos reales antes de prometer importación.
- Un foro de intervals.icu reporta que el valor de FC en reposo de Ajustes se sobrescribe con el dato diario del dispositivo. Esto justifica guardar la serie completa y no un solo valor.

**Pantallazo:** el mismo de intervals.icu (#4). Muestra la lista de campos que un usuario elige registrar.

---

## 6. Plan de alimentación según carga (Esfuerzo M)

**Qué hace y por qué ayuda.** Sugiere un objetivo de carbohidratos y proteína para el día según la carga planeada o realizada. Un día de descanso y un día de dos horas de intervalos no deberían tener la misma ingesta.

**Cálculo (propuesta, rangos a verificar):** gramos de carbohidrato por kg de peso según la duración del entrenamiento del día. Los rangos de consenso de la literatura (p. ej., ACSM 2016 / COI 2011) van de bajo (3–5 g/kg) a muy alto (8–12 g/kg). **No verifiqué estos rangos en la fuente primaria durante esta investigación;** deben revisarse antes de implementarlos.

- Carbohidrato día (g) = peso (kg) × g/kg según banda de carga.
- Opcional: sumar los g/h de #3 para los minutos de salida.

**Datos en Etapa:** peso y duración. El peso hoy es un valor fijo; con #5 pasa a serie diaria.

**Advertencia:** es una orientación general, no una pauta nutricional individual. Debe presentarse como tal y con una nota que recomiende consultar a un profesional para casos con condiciones médicas o trastornos alimentarios.

**Pantallazo:** el mismo artículo de TrainingPeaks (#3), que ilustra la relación entre gasto, intensidad y necesidad de combustible.

---

## 7. Readiness / recovery score (Esfuerzo L)

**Qué hace y por qué ayuda.** Resume en un número de 0–100 si el cuerpo está listo para una carga fuerte hoy. La idea de los wearables es que el número sea comparable con la línea base personal, no con una población.

**Cómo lo hacen las referencias (sin fórmulas publicadas):**

- **Whoop:** la recuperación se basa en HRV, FC en reposo y calidad de sueño. Un usuario de la comunidad oficial lo describe así: verde (alta), amarillo (moderada), rojo (baja). La fórmula exacta no se publica. El artículo oficial de Whoop bloqueó la captura automática (Cloudflare), así que la referencia visual es la página de la comunidad.
- **Oura:** el readiness usa contribuyentes (FC en reposo, HRV, temperatura, sueño, actividad reciente) comparados con la media personal. Tarda hasta dos semanas en aprender las medias. Escala: 85–100 óptimo, 70–84 bueno, 60–69 regular, 0–59 atención.
- **HRV4Training:** línea base de ~7 días frente a un rango normal de 1–2 meses; el cuestionario matutino ajusta la recomendación.

**Propuesta para Etapa (heurística, no validada):**

- z_HRV = (ln rMSSD hoy − media 28 d) / desviación 28 d
- z_FCrep = (FC reposo hoy − media 28 d) / desviación 28 d (signo invertido: subir es peor)
- Readiness = 50 + 12·z_HRV − 6·z_FCrep + 10·(sueño/objetivo − 1), acotado a 0–100
- Semáforo: ≥ 67 verde, 34–66 amarillo, ≤ 33 rojo (mismos cortes que usa Whoop, por convención)

Los pesos son arbitrarios y deben calibrarse con datos del usuario. Mostrar el número sin los datos de entrada genera falsa precisión.

**Datos en Etapa:** ninguno. Requiere #5 y al menos 2–4 semanas de historial antes de mostrar una cifra con sentido. Sin historial, debe mostrarse "calibrando", como hace Whoop en sus primeros días.

**Pantallazos:** el contribuyente de Oura (readiness con su escala) y la descripción de Whoop en la comunidad.

![Oura: Readiness Score con contribuyentes y escala](/Users/marlonr/Documents/Ciclismo/research/features/recovery-nutrition/oura-readiness-contributors.png)

*Fuente: https://ouraring.com/readiness-score (captura pública; el banner de cookies de Oura cubre parte de la página).*

![Comunidad WHOOP: pregunta sobre cómo se calcula la recuperación](/Users/marlonr/Documents/Ciclismo/research/features/recovery-nutrition/whoop-community-recovery.png)

*Fuente: https://www.community.whoop.com/t/what-is-the-recovery-score-and-how-is-it-calculated/107 (respuesta de un usuario, no oficial).*

**Referencia adicional:** HRV4Training (aplicación de HRV matinal, medición con cámara del teléfono). La revisión de Coach describe el funcionamiento y señala que las opiniones sobre su precisión están divididas.

![HRV4Training: artículo de Coach sobre la app y su medición matinal](/Users/marlonr/Documents/Ciclismo/research/features/recovery-nutrition/hrv4training-app.png)

*Fuente: https://www.coachweb.com/gear/fitness-apps/hrv4training-app-heart-rate-variability (captura pública).*

---

## Fuentes consultadas

- Foster et al. (1998, 2001) — método de sRPE y monotonía/strain (citas secundarias; no abrí los originales).
- Biol Sport 2023;40(4):1107–1115 — Tabla 1: definiciones de carga, monotonía, strain y ratio agudo:crónico. https://pmc.ncbi.nlm.nih.gov/articles/PMC10588585/table/t0001/
- intervals.icu — Wellness: https://www.intervals.icu/features/wellness/ · Track: https://www.intervals.icu/features/track/
- TrainingPeaks — Fueling Insights: https://www.trainingpeaks.com/coach-blog/introducing-fueling-insights/
- Oura — Readiness Score: https://ouraring.com/readiness-score
- WHOOP Community — cómo se calcula la recuperación: https://www.community.whoop.com/t/what-is-the-recovery-score-and-how-is-it-calculated/107
- Coach — HRV4Training: https://www.coachweb.com/gear/fitness-apps/hrv4training-app-heart-rate-variability
- Trainright (Jim Rutberg) — ejemplo kJ → CHO/h, citado en búsquedas; no abierto directamente.

## Limitaciones de la investigación

- **Whoop oficial:** Cloudflare bloqueó la captura de `whoop.com/thelocker/...`. Se usó la página de la comunidad, que es una respuesta de usuario.
- **Fuelin, Supersapiens y Hexis:** no encontré información verificable sobre Fuelin en la búsqueda, y no investigué Supersapiens ni Hexis en detalle. Quedan fuera de este informe.
- **Umbrales y rangos:** los valores de monotonía (2,0), ACWR (1,5) y g/kg son orientativos y no se verificaron en fuentes primarias. Deben validarse antes de implementarse.
- **Pantallazos:** son capturas de páginas públicas, con banners de cookies en algunos casos. Se tomaron con Playwright 1.65 en Chromium y se guardaron en esta carpeta.
- **Git:** no se hizo commit ni cambio de rama. Los cambios quedan como archivos sin rastrear dentro de `research/features/recovery-nutrition/`.
