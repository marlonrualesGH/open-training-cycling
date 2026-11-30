# Investigación de producto: funciones de análisis y planificación para Etapa

Comparación con **intervals.icu**, **Xert**, **TrainerRoad** y **Golden Cheetah**, cruzada con lo que Etapa ya implementa en `src/lib/*.ts` y `src/components/*.tsx`.

> Estado: investigación. No se modificó código de la aplicación, no hay commits ni cambios de rama.

---

## 1. Lo que Etapa ya tiene (para no proponer duplicados)

| Capacidad | Dónde está en Etapa | Comentario |
|---|---|---|
| NP, IF, TSS (con respaldo por FC) | `src/lib/analytics.ts` | Completo |
| Zonas Coggan Z1–Z7 y FC Z1–Z5 | `analytics.ts` (`computePowerZones`, `computeHrZones`) | Completo |
| Esfuerzos pico 5 s / 1 min / 5 min / 20 min | `analytics.ts:808` (`computePeakEfforts`) | Solo 4 duraciones fijas, **por salida** |
| Desacople aeróbico (Pw:HR o velocidad:FC) | `src/lib/rideInsights.ts:891` (`computeAerobicDecoupling`) | Por salida, mitad 1 vs mitad 2 |
| Mejores 5 y 20 min sostenidos | `rideInsights.ts:1049` | Por salida |
| Subidas, terreno, etapa clasificada | `rideInsights.ts` | Completo |
| CTL / ATL / TSB (42 días) | `src/lib/seasonAnalytics.ts`, `SeasonView.tsx` | Completo |
| Zonas agregadas de temporada | `seasonAnalytics.ts:1130` (`aggregateZonesForRides`) | Existe, sin índice de polarización |
| Etiqueta "Polarizado (Seiler 3Z)" | `analytics.ts:562–615` | Solo es un preajuste de zonas, **no calcula el índice** |
| Constructor de entrenamientos | `WorkoutBuilderView.tsx` | Diseña, pero no compara con lo realizado |
| **FTP** | `src/types/ride.ts:71` (`ftpWatts`, valor manual) | **Único parámetro de potencia**: no hay CP, W′ ni Pmax |

**Hueco principal:** Etapa modela la potencia como *una* FTP fija y cada salida por separado. No tiene curva de potencia de temporada, modelo CP/W′, ni balance de W′.

---

## 2. Ranking (impacto vs. esfuerzo)

| # | Función | Impacto para entrenar | Esfuerzo | Base en Etapa |
|---|---|---|---|---|
| 1 | Índice de polarización y reparto de intensidad en temporada | Alto | **S** | Zonas de temporada ya agregadas |
| 2 | Tendencia de desacople Pw:HR por temporada (eficiencia aeróbica) | Medio-alto | **S** | Desacople por salida ya existe |
| 3 | Curva de potencia de temporada con comparación entre temporadas | Alto | **M** | Serie 1 Hz por salida ya existe |
| 4 | Balance de W′ (W′bal) en la salida | Alto | **M** | Potencia 1 Hz; falta CP y W′ en ajustes |
| 5 | Modelo CP / W′ / Pmax, eFTP y sugerencia de FTP | Muy alto | **L** | Depende de #3 |
| 6 | Planes adaptativos y niveles de progresión (estilo TrainerRoad) | Muy alto | **L** | Constructor existe; falta cumplimiento |
| 7 | Firma de fitness y "breakthroughs" (estilo Xert) | Alto | **L** (modelo propietario) | Depende de #3 y #5 |

---

## 3. Funciones detalladas

### 3.1 Índice de polarización y reparto de intensidad (temporada)

**Qué hace.** Resume en un solo número si el entrenamiento de la temporada es *polarizado* (mucho tiempo muy suave y una parte intensa, poco en el "medio") o *piramidal/gris* (demasiado tiempo en zona media). Ayuda a ver si el volumen fácil es realmente fácil y si la intensidad está bien distribuida.

**Cálculo.**
- Agrupar las zonas en tres bloques (aproximación a Seiler 3Z a validar): **baja** = Z1–Z2, **moderada** = Z3, **alta** = Z4–Z7.
- Índice de Polarización (Treff et al., 2019), según lo cita la comunidad de Golden Cheetah: un valor **< 2** indica entrenamiento no polarizado.
  - **Fórmula exacta pendiente de verificar** en el artículo original antes de implementarla; los foros no coinciden en la notación de porcentajes.
- Mostrar también el porcentaje de tiempo en cada bloque por semana (barra apilada).

**Datos en Etapa.** `aggregateZonesForRides` ya entrega tiempo por zona para la temporada (`seasonAnalytics.ts:1130`). Sólo falta agrupar y calcular. Coste: pocas líneas y un componente pequeño en `SeasonView`.

**Esfuerzo:** **S**

**Fuentes**
- Hilo de Golden Cheetah que cita Treff et al. (2019): https://groups.google.com/g/golden-cheetah-users/c/KFX75FWrOTE
- Golden Cheetah (casilla "Polarized" en el histograma de FC): https://goldencheetah.org/

**Pantallazo.** No encontré un gráfico oficial del índice. La imagen es el diagrama de umbrales LT1/LT2 de Golden Cheetah: sirve para entender las tres zonas, **no muestra el índice**.

![Diagrama de zonas LT1/LT2 de Golden Cheetah (referencia conceptual)](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/05-gc-polarized-zones.png)

---

### 3.2 Tendencia de desacople Pw:HR por temporada (eficiencia aeróbica)

**Qué hace.** Mide cuánto baja la eficiencia (potencia por latido) durante una salida larga a intensidad constante. Un desacople bajo indica buena base aeróbica. Con la tendencia en el tiempo se ve si la base mejora.

**Cálculo.**
- Eficiencia `EF = NP / FC media` (o potencia media / FC media) en cada mitad de la salida.
- Desacople: `Pw:HR % = (EF₁ − EF₂) / EF₁ × 100`. Referencia de la comunidad: **< 5 %** es buena base (Runalyze lo define igual).
- Mejoras propuestas: (a) usar sólo salidas estables de **≥ 60–90 min** y IF bajo; (b) serie temporal de EF por salida para ver la tendencia; (c) media móvil de 60 s con retardo de FC (*HR lag*), como hace intervals.icu.

**Datos en Etapa.** Ya existe el cálculo por salida (`rideInsights.ts:891`) con mitades y respaldo por velocidad. Lo nuevo es llevarlo a la temporada y filtrar salidas estables. No es una función nueva, sino una extensión.

**Esfuerzo:** **S**

**Fuentes**
- Página oficial de intervals.icu, desacople: https://www.intervals.icu/features/decoupling/
- Variante Seiler con media móvil de 60 s: https://www.intervals.icu/features/seiler-decoupling/
- Definición con fórmula (Runalyze): https://runalyze.com/glossary/aerobic-decoupling

**Pantallazos**

Gráfico de potencia/FC por minuto con mitades y lag de FC de intervals.icu:

![Desacople Pw:HR de intervals.icu (potencia/FC por minuto, mitades y lag)](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/10-intervals-decoupling.png)

Variante Seiler de intervals.icu:

![Desacople estilo Seiler de intervals.icu](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/11-intervals-seiler-decoupling.png)

---

### 3.3 Curva de potencia de temporada con comparación entre temporadas

**Qué hace.** Muestra la mejor potencia sostenida para cada duración (de 1 s a 1 h o más) en toda la temporada, y la superpone con la temporada anterior. Así se ve en qué duraciones mejoraste (sprint, VO₂max, umbral o resistencia) y dónde no.

**Cálculo.**
- Para cada duración `d` (propuesta: 1, 5, 15, 60, 180, 300, 600, 1200, 3600 s): `MMP(d) = máx sobre todas las salidas de la media móvil de potencia de ventana d`.
- Calcular con la serie de 1 Hz ya construida por `build1HzSeries`. Conviene guardar el resultado por salida en `IndexedDB` para no recalcular todo.
- Comparar temporadas (año natural o rango elegido) y mostrar la diferencia en W y W/kg.

**Datos en Etapa.** `computePeakEfforts` (`analytics.ts:808`) ya hace la ventana deslizante, pero sólo para cuatro duraciones y por salida. La generalización a una curva es directa. Hace falta peso del atleta (ya está en ajustes para W/kg).

**Esfuerzo:** **M**

**Fuentes**
- Página oficial de intervals.icu, curva de potencia (comparación entre temporadas, W/kg, MAP): https://www.intervals.icu/features/power-curve/
- Discusión de eFTP y curva en el foro de intervals.icu: https://forum.intervals.icu/t/ftp-mmp-eftp-how-in-calculates/4209

**Pantallazo.** Curva de potencia de temporada con eFTP y W′ para dos temporadas. La imagen es de la página oficial y las fechas son de 2019–2020 (ilustración histórica).

![Curva de potencia de intervals.icu comparando dos temporadas](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/02-intervals-power-curve.png)

---

### 3.4 Balance de W′ (W′bal) en la salida

**Qué hace.** W′ es la "reserva anaeróbica" que se gasta por encima del umbral crítico (CP) y se recupera por debajo. El W′bal muestra cuánta reserva te queda en cada momento de la salida, por ejemplo cuánto margen tenías antes del último ataque.

**Cálculo (modelo diferencial de Skiba, 2012; versión integral en 2015).** Con un paso de tiempo `dt` (1 s):

```
W'bal = W'                                  # al inicio
para cada segundo con potencia P:
    si P > CP:
        W'bal = W'bal - (P - CP) * dt        # gasto por encima de CP
    si P <= CP:
        tau = 546 * exp(-0.01 * DCP) + 316   # constante de recuperación
        W'bal = W' - (W' - W'bal) * exp(-dt / tau)
        # DCP = CP - potencia media por debajo de CP (ventana reciente)
```

- Las constantes de `tau` provienen de una cita en el foro de Golden Cheetah, **no verificada** en el artículo original. Antes de implementar, confirmar en Skiba (2012) y Skiba et al. (2015).
- Los foros no coinciden en qué umbral usa Golden Cheetah (CP o FTP). Recomendación: usar CP como entrada explícita.

**Datos en Etapa.** Hay potencia 1 Hz en cada punto (`TrackPoint.powerW`). Faltan dos ajustes: **CP** y **W′**. Hoy sólo existe FTP (`ride.ts:71`). Solución mínima: CP ≈ FTP y W′ por defecto (≈ 20 kJ) marcado como supuesto en la interfaz.

**Esfuerzo:** **M** (ajustes + cálculo + capa sobre `TelemetryChart`)

**Fuentes**
- Golden Cheetah, página principal (lista W′bal entre sus funciones): https://goldencheetah.org/
- Hilo de Golden Cheetah sobre W′bal: https://groups.google.com/g/golden-cheetah-users/c/aEwntP2KGE4
- Cita de la fórmula de `tau` (no verificada): https://groups.google.com/g/golden-cheetah-users/c/9I3qD5LQujA
- Comparación de algoritmos de W′bal: https://medium.com/critical-powers/comparison-of-wbalance-algorithms-8838173e2c15

**Pantallazos**

Golden Cheetah: gráfico de estrés con W′bal y, en el pie, los parámetros usados (Tau, CP, W′):

![Gráfico de W′bal de Golden Cheetah](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/01-gc-wprime-model.png)

---

### 3.5 Modelo CP / W′ / Pmax, eFTP y sugerencia de FTP

**Qué hace.** Ajusta un modelo de curva de potencia a la curva de temporada (función #3). Obtiene CP (umbral crítico), W′ y Pmax, y de ahí una FTP estimada. Así Etapa sugiere cambiar la FTP cuando los datos lo justifican, en lugar de depender de un valor manual.

**Cálculo.**
- Modelo de 3 parámetros de Morton (forma habitual, a verificar en la literatura antes de implementar):

```
P(t) = CP + (W' / t) * (1 - exp(-t * (Pmax - CP) / W'))
```

- Ajuste por mínimos cuadrados sobre los puntos de la curva entre ~3 y 20 min (la comunidad recomienda no usar duraciones muy cortas).
- **eFTP** (intervals.icu): según el desarrollador, sale de la curva de Morton más cercana y la FTP se lee de la potencia de 1 h de esa curva. Requiere un mínimo de duración configurable (por defecto 180 s).
- Sugerencia: si la eFTP supera la FTP actual de forma sostenida, ofrecer actualizar (con confirmación).

**Datos en Etapa.** Depende de la curva de temporada (#3). Se necesitan además rutinas de ajuste numérico, que no existen hoy.

**Alternativa de referencia:** TrainerRoad (AI FTP Detection) usa aprendizaje automático sobre datos de potencia. Sus cifras de precisión (por ejemplo "38 % menos probabilidad de sobreestimar") son de marketing, no independientes.

**Esfuerzo:** **L**

**Fuentes**
- Foro de intervals.icu, modelo de potencia y eFTP: https://forum.intervals.icu/t/power-model-now-complete/1680
- Cómo se calcula eFTP/MMP: https://forum.intervals.icu/t/ftp-mmp-eftp-how-in-calculates/4209
- Página de curva de intervals.icu (modelos CP, Morton 3P, Monod-Scherrer): https://www.intervals.icu/features/power-curve/
- Soporte de TrainerRoad, AI FTP Detection: https://support.trainerroad.com/hc/en-us/articles/4415864080155-How-to-Use-AI-FTP-Detection
- Blog de TrainerRoad sobre AI FTP: https://www.trainerroad.com/blog/a-data-driven-explanation-of-the-latest-updates-to-ai-ftp-detection/

**Pantallazos**

Golden Cheetah: modelo CP con W′, CP, Pmax y FTP calculados:

![Modelo CP de Golden Cheetah con W′, CP, Pmax y FTP](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/02-gc-critical-power-chart.png)

Golden Cheetah: fotograma de un vídeo sobre ajuste de curvas de potencia (métodos de ajuste):

![Fotograma de Golden Cheetah sobre ajuste de modelos de curva de potencia](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/03-gc-cp-model-fitting-video.png)

TrainerRoad: panel "AI FTP Detection" con la FTP nueva propuesta (imagen de marketing de TrainerRoad):

![Detección de FTP de TrainerRoad](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/04-tr-ai-ftp-detection-data.png)

---

### 3.6 Planes adaptativos y niveles de progresión (estilo TrainerRoad)

**Qué hace.** Compara lo planificado con lo realizado y ajusta la carga de las siguientes semanas. Si cumples y te ves con margen, sube la carga; si no llegas, la baja. Así el plan se mantiene en el punto justo de dificultad.

**Cálculo (propuesta, no es un algoritmo publicado).**
- Cumplimiento por semana: `cumplimiento = TSS real / TSS planificado` (por zona si se quiere más detalle).
- Ajuste de la carga de la semana siguiente: subir o bajar en un 5–10 % según el cumplimiento y la forma (TSB).
- Niveles de progresión por zona: TrainerRoad los describe en escala 1–10, por zona de entrenamiento, actualizados después de cada sesión, y recalibrados cuando cambia la FTP.

**Datos en Etapa.** El constructor de entrenamientos (`WorkoutBuilderView.tsx`) define la sesión planificada en % FTP. Faltan: un calendario de sesiones planificadas, comparar con el TSS real de cada salida, y guardar el resultado. Los datos de TSS y TSB ya se calculan.

**Advertencia de fuente:** TrainerRoad habla de niveles 1–10; BikeRadar los describe como siete áreas. Se toma la descripción oficial de TrainerRoad.

**Esfuerzo:** **L** (requiere calendario y persistencia del plan)

**Fuentes**
- Blog de TrainerRoad, guía sobre entrenamiento inteligente y Adaptive Training: https://www.trainerroad.com/blog/trainerroad-a-beginners-guide-to-smarter-cycling-training/
- Blog de TrainerRoad sobre TrainerRoad AI (novedades): https://www.trainerroad.com/blog/?p=77173

**Pantallazo.** Vista de TrainerRoad AI con dificultad predicha por sesión y FTP predicha (imagen oficial de TrainerRoad):

![Novedades de TrainerRoad AI: dificultad predicha y FTP predicha](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/07-tr-adaptive-whatsnew.png)

---

### 3.7 Firma de fitness y "breakthroughs" (estilo Xert)

**Qué hace.** Xert modela tu rendimiento con tres parámetros (Threshold Power, HIE y Peak Power). Cuando una salida supera la **potencia máxima disponible (MPA)** que predice el modelo, marca un *breakthrough* (bronce, plata u oro según cuántos de los tres parámetros mejoran). Así detecta mejoras en salidas normales, no sólo en tests.

**Cálculo.** El modelo de Xert no está publicado. Según su centro de ayuda:
- MPA empieza en Peak Power (fresco) y baja con la fatiga hasta Threshold Power.
- Breakthrough: potencia > MPA predicha.
- Las señales de menos de 5 s se ignoran al detectar breakthroughs.
- Si no hay breakthroughs durante varias semanas, la firma se considera desactualizada; el "signature decay" limita cuánto se mueve la firma entre breakthroughs.

**Versión simplificada para Etapa:** si un esfuerzo de 5 o 20 min supera el mejor valor guardado para esa duración en la temporada, marcar un "breakthrough" y sugerir actualizar la FTP. Es una heurística, no el modelo de Xert.

**Datos en Etapa.** Requiere la curva de temporada (#3) y la sugerencia de FTP (#5).

**Esfuerzo:** **L** (la versión heurística es **M**)

**Fuentes**
- Centro de ayuda de Xert (artículo sobre extracción de firma): https://baronbiosys.zendesk.com/hc/en-us/articles/43764113345677-Signature-Extraction *(bloqueado por Cloudflare en la captura; la información se obtuvo por búsqueda)*
- Hilo de TrainerRoad sobre MPA de Xert: https://www.trainerroad.com/forum/t/xert-mpa-question/36953
- Foro de Xert (hilo con respuestas sobre breakthrough): https://forum.xertonline.com/t/so-what-am-i-doing-wrong-here/34964

**Pantallazo.** No conseguí una captura limpia de la interfaz de firma de Xert: su centro de ayuda muestra un desafío de Cloudflare y la página principal es el inicio de sesión. La imagen es una foto de la pantalla del dispositivo Xert publicada en su foro (no es la interfaz web ni muestra la firma). Se usa sólo como referencia visual del hardware.

![Pantalla de un dispositivo Xert (foto publicada en el foro de Xert)](/Users/marlonr/Documents/Ciclismo/research/features/intervals-xert-trainerroad/img/12-xert-device-screen-forum-photo.jpeg)

---

## 4. Notas de verificación

- **Fórmulas no verificadas en el original:** Índice de Polarización (Treff 2019), constantes de `tau` en W′bal (Skiba), y la forma de Morton 3P. Antes de codificar, leer los artículos.
- **Imágenes de marketing:** las de TrainerRoad muestran cifras de la propia compañía; no son resultados independientes.
- **Sin pantallazo oficial** del Índice de Polarización ni de la firma de Xert. Se indica en cada sección.
- **Uso de las imágenes:** son capturas de páginas públicas de terceros, guardadas sólo para esta investigación interna.

## 5. Origen de cada imagen

| Archivo (en `img/`) | Origen |
|---|---|
| `01-gc-wprime-model.png` | https://www.goldencheetah.org/img/Wprime.png |
| `02-intervals-power-curve.png` | https://www.intervals.icu/_astro/power_curve.BvXKFhNR_Z1GyJqe.png |
| `02-gc-critical-power-chart.png` | https://www.goldencheetah.org/img/CPchart.png |
| `03-gc-cp-model-fitting-video.png` | https://www.goldencheetah.org/img/CriticalPowerModelFitting_video.png |
| `04-tr-ai-ftp-detection-data.png` | https://www.trainerroad.com/blog/wp-content/uploads/2026/01/AI-FTP-Detection-Data-BIG.png |
| `04-tr-ai-ftp-faq.png` | https://www.trainerroad.com/blog/wp-content/uploads/2026/01/FTP-Detection-3.0-FAQ-BIG.png |
| `05-gc-polarized-zones.png` | https://www.goldencheetah.org/img/PolarizedZones_sience.png |
| `07-tr-adaptive-whatsnew.png` | https://www.trainerroad.com/blog/wp-content/uploads/2026/01/WhatsNEW_TR_AI.png |
| `10-intervals-decoupling.png` | https://www.intervals.icu/_astro/ride_decoupling1.Cj4clU82_25phXP.png |
| `11-intervals-seiler-decoupling.png` | https://www.intervals.icu/_astro/ride_seiler_chart.Bwcq8lbt_Z1rnLMJ.png |
| `12-xert-device-screen-forum-photo.jpeg` | https://forum.xertonline.com/uploads/default/original/2X/9/95c64cb0b7fb0769b93b83015fbcf74d4b0302b2.jpeg |

Captura fallida descartada: `https://baronbiosys.zendesk.com/hc/en-us/articles/43764113345677-Signature-Extraction` (desafío de Cloudflare).
