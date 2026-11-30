/**
 * Métricas de frecuencia cardíaca para la pestaña beta "FC".
 *
 * Todo son funciones puras sobre `Ride` y `AthleteSettings`: no tocan el DOM,
 * no guardan nada y no dependen de potenciómetro.
 *
 * Funciones incluidas (ver research/features/trainingpeaks/README.md):
 *  - Récords por distancia y ritmo sostenido a FC alta
 *  - Ritmo a FC estable (análogo a la curva MMP, pero con velocidad)
 *  - Estimación del LTHR a partir de un bloque de 20 min
 *  - Plan hacia un CTL objetivo (con hrTSS cuando no hay TSS en el resumen)
 *  - Eficiencia aeróbica (EF)
 *
 * No incluido en esta versión: overlay de intervalos y cumplimiento planificado,
 * porque necesitan entrenamientos planificados con fecha (aún no existen en Etapa).
 */
import type { AthleteSettings, Ride, TrackPoint } from '../types/ride';

/** Intervalo máximo entre muestras que se cuenta como tiempo en movimiento (s). Evita pausas largas. */
const MAX_DT_SEC = 10;

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

export function getLthrBpm(settings: AthleteSettings): number {
  if (typeof settings.lthrBpm === 'number' && Number.isFinite(settings.lthrBpm)) return settings.lthrBpm;
  return Math.round(settings.maxHrBpm * 0.88);
}

/** Verdadero si al menos la mitad de los puntos tienen FC. */
export function rideHasHr(ride: Ride): boolean {
  const pts = ride.points;
  if (pts.length < 60) return false;
  let withHr = 0;
  for (const p of pts) if (typeof p.heartRateBpm === 'number' && p.heartRateBpm > 0) withHr++;
  return withHr >= pts.length * 0.5;
}

function rideYear(ride: Ride): number {
  return new Date(ride.dateIso).getFullYear();
}

/** Clave de día en hora local (AAAA-MM-DD). Evita desplazamientos por zona horaria. */
export function localDayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function dayKey(ride: Ride): string {
  return localDayKey(new Date(ride.dateIso));
}

/**
 * Sumas acumuladas ponderadas por tiempo. Permiten medias de cualquier ventana
 * en O(1): media = (cum[j] - cum[i]) / (cumT[j] - cumT[i]).
 */
interface Integrals {
  T: Float64Array;
  cumT: Float64Array;
  cumHr: Float64Array;
  cumV: Float64Array;
}

function buildIntegrals(points: TrackPoint[]): Integrals {
  const n = points.length;
  const T = new Float64Array(n);
  const cumT = new Float64Array(n + 1);
  const cumHr = new Float64Array(n + 1);
  const cumV = new Float64Array(n + 1);
  for (let k = 0; k < n; k++) T[k] = points[k].timeSec;
  for (let k = 0; k < n; k++) {
    const dt = k < n - 1 ? Math.min(Math.max(T[k + 1] - T[k], 0), MAX_DT_SEC) : 0;
    const hr = points[k].heartRateBpm ?? 0;
    const v = points[k].speedKmh ?? 0;
    cumT[k + 1] = cumT[k] + dt;
    cumHr[k + 1] = cumHr[k] + hr * dt;
    cumV[k + 1] = cumV[k] + v * dt;
  }
  return { T, cumT, cumHr, cumV };
}

/* ------------------------------------------------------------------ */
/* Ventanas y mejores tiempos                                          */
/* ------------------------------------------------------------------ */

export interface SustainedWindow {
  avgSpeedKmh: number;
  avgHrBpm: number;
  startSec: number;
}

/**
 * Mejor ventana continua de `windowSec` segundos por velocidad media.
 * Si `minHrBpm` se indica, solo cuenta ventanas con FC media ≥ ese valor.
 */
export function bestSustainedWindow(ride: Ride, windowSec: number, minHrBpm?: number): SustainedWindow | null {
  const pts = ride.points;
  if (pts.length < 2) return null;
  const I = buildIntegrals(pts);
  const n = pts.length;
  let best: SustainedWindow | null = null;
  let i = 0;
  for (let j = 1; j <= n; j++) {
    // Avanza el inicio mientras la ventana siga siendo ≥ windowSec
    while (i < j - 1 && I.cumT[j] - I.cumT[i + 1] >= windowSec) i++;
    const span = I.cumT[j] - I.cumT[i];
    if (span < windowSec) continue;
    const avgHr = (I.cumHr[j] - I.cumHr[i]) / span;
    if (minHrBpm !== undefined && avgHr < minHrBpm) continue;
    const avgSpeedKmh = (I.cumV[j] - I.cumV[i]) / span;
    if (!best || avgSpeedKmh > best.avgSpeedKmh) {
      best = { avgSpeedKmh, avgHrBpm: avgHr, startSec: I.T[i] };
    }
  }
  return best;
}

/** Tiempo mínimo (s) para recorrer `km` kilómetros, usando la distancia acumulada del GPS. */
export function bestTimeForKm(ride: Ride, km: number): number | null {
  const pts = ride.points;
  const D = km * 1000;
  if (pts.length < 2 || pts[pts.length - 1].distanceM < D) return null;
  let best = Infinity;
  let i = 0;
  for (let j = 0; j < pts.length; j++) {
    while (i + 1 < j && pts[j].distanceM - pts[i + 1].distanceM >= D) i++;
    if (pts[j].distanceM - pts[i].distanceM >= D) {
      best = Math.min(best, pts[j].timeSec - pts[i].timeSec);
    }
  }
  return Number.isFinite(best) ? best : null;
}

/* ------------------------------------------------------------------ */
/* 1. Récords por distancia y ritmo sostenido                          */
/* ------------------------------------------------------------------ */

export interface RecordEntry {
  value: number;      // segundos (tiempos) o km/h (velocidad)
  rideId: string;
  rideName: string;
  dateIso: string;
}

export interface RecordRow {
  label: string;
  unit: 'time' | 'speed';
  year: RecordEntry | null;
  allTime: RecordEntry | null;
}

export function buildRecords(rides: Ride[], settings: AthleteSettings, now: Date = new Date()): RecordRow[] {
  const lthr = getLthrBpm(settings);
  const currentYear = now.getFullYear();
  const hr = rides.filter(rideHasHr);
  const distances = [5, 10, 20, 40];

  const rows: RecordRow[] = distances.map((km) => {
    let allTime: RecordEntry | null = null;
    let year: RecordEntry | null = null;
    for (const r of rides) {
      const t = bestTimeForKm(r, km);
      if (t === null) continue;
      const entry = { value: t, rideId: r.id, rideName: r.name, dateIso: r.dateIso };
      if (!allTime || t < allTime.value) allTime = entry;
      if (rideYear(r) === currentYear && (!year || t < year.value)) year = entry;
    }
    return { label: `${km} km`, unit: 'time' as const, year, allTime };
  });

  // Velocidad más alta sostenida 20 min con FC ≥ 85 % LTHR (solo salidas con FC)
  let allTime: RecordEntry | null = null;
  let year: RecordEntry | null = null;
  for (const r of hr) {
    const w = bestSustainedWindow(r, 1200, 0.85 * lthr);
    if (!w) continue;
    const entry = { value: w.avgSpeedKmh, rideId: r.id, rideName: r.name, dateIso: r.dateIso };
    if (!allTime || entry.value > allTime.value) allTime = entry;
    if (rideYear(r) === currentYear && (!year || entry.value > year.value)) year = entry;
  }
  rows.push({ label: '20 min ≥ 85 % LTHR', unit: 'speed', year, allTime });
  return rows;
}

/* ------------------------------------------------------------------ */
/* 2. Ritmo a FC estable                                               */
/* ------------------------------------------------------------------ */

export interface StableSpeedPoint {
  dayIndex: number;     // días desde el primer dato (para el eje X)
  dateIso: string;
  speedKmh: number;     // mediana de velocidad en la franja de FC
}

/**
 * Por salida: mediana de la velocidad mientras la FC está en [loBpm, hiBpm],
 * descartando los primeros 3 min. Exige al menos 2,5 min dentro de la franja.
 */
export function stableSpeedSeries(rides: Ride[], loBpm = 137, hiBpm = 143): StableSpeedPoint[] {
  const out: Array<{ dateIso: string; speedKmh: number; ms: number }> = [];
  for (const r of rides) {
    if (!rideHasHr(r)) continue;
    const pts = r.points;
    const speeds: number[] = [];
    let secInBand = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const p = pts[k];
      if (p.timeSec < 180) continue;
      const h = p.heartRateBpm ?? 0;
      if (h >= loBpm && h <= hiBpm && typeof p.speedKmh === 'number') {
        speeds.push(p.speedKmh);
        secInBand += Math.min(Math.max(pts[k + 1].timeSec - p.timeSec, 0), MAX_DT_SEC);
      }
    }
    if (secInBand < 150 || speeds.length === 0) continue;
    speeds.sort((a, b) => a - b);
    out.push({ dateIso: r.dateIso, speedKmh: speeds[Math.floor(speeds.length / 2)], ms: Date.parse(r.dateIso) });
  }
  out.sort((a, b) => a.ms - b.ms);
  if (out.length === 0) return [];
  const origin = out[0].ms;
  return out.map((o) => ({
    dayIndex: (o.ms - origin) / 86400000,
    dateIso: o.dateIso,
    speedKmh: o.speedKmh,
  }));
}

/** Media móvil de `windowDays` días, evaluada en cada punto. */
export function rollingMean(points: StableSpeedPoint[], windowDays = 30): Array<{ dayIndex: number; value: number }> {
  return points.map((p) => {
    const win = points.filter((q) => q.dayIndex <= p.dayIndex && q.dayIndex > p.dayIndex - windowDays);
    const mean = win.reduce((a, q) => a + q.speedKmh, 0) / win.length;
    return { dayIndex: p.dayIndex, value: mean };
  });
}

/** Media de los primeros y últimos `days` días de la serie. */
export function firstLastMeans(points: StableSpeedPoint[], days = 60): { first: number | null; last: number | null } {
  if (points.length === 0) return { first: null, last: null };
  const maxDay = points[points.length - 1].dayIndex;
  const mean = (arr: StableSpeedPoint[]) => (arr.length ? arr.reduce((a, p) => a + p.speedKmh, 0) / arr.length : null);
  return {
    first: mean(points.filter((p) => p.dayIndex < days)),
    last: mean(points.filter((p) => p.dayIndex >= maxDay - days)),
  };
}

/* ------------------------------------------------------------------ */
/* 3. Estimación del LTHR                                              */
/* ------------------------------------------------------------------ */

export interface LthrEstimate {
  currentBpm: number;
  candidateBpm: number | null;   // null si no hay un bloque válido
  block: { rideName: string; dateIso: string; speedKmh: number; avgHrBpm: number } | null;
}

/**
 * Busca en los últimos `days` días el mejor bloque de 20 min con FC ≥ 90 % del LTHR
 * (el de mayor velocidad media) y propone LTHR = 0,95 · FC media del bloque
 * (regla de Joe Friel para un test de 20 min). No aplica el cambio: solo lo propone.
 */
export function estimateLthr(rides: Ride[], settings: AthleteSettings, now: Date = new Date(), days = 30): LthrEstimate {
  const currentBpm = getLthrBpm(settings);
  const since = now.getTime() - days * 86400000;
  let best: { ride: Ride; w: SustainedWindow } | null = null;
  for (const r of rides) {
    if (Date.parse(r.dateIso) < since || !rideHasHr(r)) continue;
    const w = bestSustainedWindow(r, 1200, 0.9 * currentBpm);
    if (w && (!best || w.avgSpeedKmh > best.w.avgSpeedKmh)) best = { ride: r, w };
  }
  if (!best) return { currentBpm, candidateBpm: null, block: null };
  return {
    currentBpm,
    candidateBpm: Math.round(best.w.avgHrBpm * 0.95),
    block: { rideName: best.ride.name, dateIso: best.ride.dateIso, speedKmh: best.w.avgSpeedKmh, avgHrBpm: best.w.avgHrBpm },
  };
}

/* ------------------------------------------------------------------ */
/* 4. Carga (hrTSS) y PMC                                              */
/* ------------------------------------------------------------------ */

/**
 * TSS de una salida. Usa el TSS del resumen si existe; si no, estima un hrTSS
 * con la fórmula de Banister, igual que la app. Devuelve 0 sin FC.
 */
export function rideLoad(ride: Ride, settings: AthleteSettings): number {
  if (typeof ride.summary.tss === 'number' && Number.isFinite(ride.summary.tss)) return ride.summary.tss;
  const rest = settings.restingHrBpm, max = settings.maxHrBpm;
  const span = Math.max(1, max - rest);
  const lthrHrr = Math.min(0.95, Math.max(0.65, (getLthrBpm(settings) - rest) / span));
  const thr1h = 60 * lthrHrr * 0.64 * Math.exp(1.92 * lthrHrr);
  let trimp = 0;
  const pts = ride.points;
  for (let k = 0; k < pts.length - 1; k++) {
    const h = pts[k].heartRateBpm;
    if (!h) continue;
    const dt = Math.min(Math.max(pts[k + 1].timeSec - pts[k].timeSec, 0), MAX_DT_SEC) / 60;
    const x = Math.max(0, (h - rest) / span);
    trimp += dt * x * 0.64 * Math.exp(1.92 * x);
  }
  return trimp / thr1h * 100;
}

export interface PmcDay {
  dayKey: string;
  tss: number;
  ctl: number;
  atl: number;
}

/** PMC diario (CTL 42 días, ATL 7 días), desde el primer día con datos hasta `now`. */
export function buildPmc(rides: Ride[], settings: AthleteSettings, now: Date = new Date()): PmcDay[] {
  if (rides.length === 0) return [];
  const load = new Map<string, number>();
  for (const r of rides) load.set(dayKey(r), (load.get(dayKey(r)) ?? 0) + rideLoad(r, settings));
  const keys = [...load.keys()].sort();
  const [y, mo, da] = keys[0].split('-').map(Number);
  const start = new Date(y, mo - 1, da);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const out: PmcDay[] = [];
  let ctl = 0, atl = 0;
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const key = localDayKey(d);
    const tss = load.get(key) ?? 0;
    ctl += (tss - ctl) / 42;
    atl += (tss - atl) / 7;
    out.push({ dayKey: key, tss, ctl, atl });
  }
  return out;
}

/** Límite orientativo de rampa semanal de CTL según el CTL actual (guía de TrainingPeaks). */
export function rampLimitFor(ctl: number): number {
  if (ctl <= 45) return 3;
  if (ctl <= 70) return 4;
  return 5;
}

export interface AtpPlan {
  ctl0: number;
  goalCtl: number;
  weeks: number;
  dailyTss: number;        // TSS diario constante necesario
  weeklyTss: number;
  maxWeeklyRamp: number;   // mayor incremento de CTL en 7 días de la proyección
  rampLimit: number;
  projection: number[];    // CTL diario proyectado
}

/**
 * TSS diario constante necesario para llegar a `goalCtl` en `weeks` semanas:
 *   x = (CTL_obj − a^N · CTL_0) / (1 − a^N),  a = 41/42,  N = 7·weeks
 */
export function planToGoalCtl(ctl0: number, goalCtl: number, weeks: number): AtpPlan {
  const N = Math.max(1, Math.round(weeks * 7));
  const a = 41 / 42;
  const aN = Math.pow(a, N);
  const x = (goalCtl - aN * ctl0) / (1 - aN);
  const projection: number[] = [];
  let c = ctl0;
  for (let t = 1; t <= N; t++) {
    c = c + (x - c) / 42;
    projection.push(c);
  }
  let maxWeeklyRamp = 0;
  for (let t = 7; t < projection.length; t++) {
    maxWeeklyRamp = Math.max(maxWeeklyRamp, projection[t] - projection[t - 7]);
  }
  return {
    ctl0,
    goalCtl,
    weeks,
    dailyTss: x,
    weeklyTss: x * 7,
    maxWeeklyRamp,
    rampLimit: rampLimitFor(ctl0),
    projection,
  };
}

/* ------------------------------------------------------------------ */
/* 5. Eficiencia aeróbica (EF)                                         */
/* ------------------------------------------------------------------ */

export interface EfPoint {
  dayIndex: number;
  dateIso: string;
  ef: number;   // (m/min) / (lpm)
}

/** EF = velocidad media (m/min) / FC media (lpm), solo en salidas ≥ 20 min y FC < 80 % LTHR. */
export function efficiencySeries(rides: Ride[], settings: AthleteSettings): EfPoint[] {
  const lthr = getLthrBpm(settings);
  const out: Array<{ dateIso: string; ef: number; ms: number }> = [];
  for (const r of rides) {
    if (!rideHasHr(r) || r.summary.movingTimeSec < 1200) continue;
    const I = buildIntegrals(r.points);
    const span = I.cumT[r.points.length];
    if (span <= 0) continue;
    const avgHr = I.cumHr[r.points.length] / span;
    const avgV = I.cumV[r.points.length] / span;
    if (avgHr <= 0 || avgHr >= 0.8 * lthr) continue;
    out.push({ dateIso: r.dateIso, ef: (avgV * 1000 / 60) / avgHr, ms: Date.parse(r.dateIso) });
  }
  out.sort((a, b) => a.ms - b.ms);
  if (out.length === 0) return [];
  const origin = out[0].ms;
  return out.map((o) => ({ dayIndex: (o.ms - origin) / 86400000, dateIso: o.dateIso, ef: o.ef }));
}
