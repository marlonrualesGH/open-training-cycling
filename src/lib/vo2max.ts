import type { AthleteSettings, Ride, TrackPoint } from '../types/ride';

/**
 * Estimación de VO₂ máx. solo con frecuencia cardíaca (sin potenciómetro).
 *
 * Flujo:
 *  1. Se busca el tramo más intenso de 20 min con velocidad y FC estables, en llano.
 *  2. Se estima la potencia de ese tramo a partir de velocidad, pendiente y masa
 *     (modelo físico: rodadura + aire + gravedad), porque no hay potenciómetro.
 *  3. Se pasa la potencia a VO₂ con la ecuación ACSM de ciclismo y se ajusta a
 *     VO₂ máx. con la reserva de FC (Karvonen): VO₂máx ≈ 3,5 + (VO₂ − 3,5) / %FCR.
 *
 * Es una aproximación: el error es alto (calor, cafeína, viento y CdA supuesto
 * afectan al resultado). Solo se usan las salidas que el usuario marca como intento.
 */

export interface Vo2Params {
  bikeWeightKg: number; // peso de la bici (sin ciclista)
  cdaM2: number;        // área frontal × coeficiente de arrastre (m²)
  crr: number;          // coeficiente de rodadura
}

// Valores por defecto: MTB de ~15 kg, posición vertical y neumáticos de taco.
// Se pueden cambiar en el panel de VO₂ máx. (se guardan en el navegador).
export const DEFAULT_VO2_PARAMS: Vo2Params = {
  bikeWeightKg: 15,
  cdaM2: 0.46,
  crr: 0.008,
};

const VO2_PARAMS_KEY = 'etapa_vo2_params_v1';

const WINDOW_SEC = 20 * 60;   // duración del tramo estable
const MAX_GAP_SEC = 10;       // hueco máximo entre muestras (pausas)
const MIN_MOVING_MS = 2.0;    // velocidad mínima para contar como pedaleo
const MIN_PCT_FCR = 0.7;      // por debajo, la división por %FCR no es fiable
const MAX_HR_SD = 6;          // variación de FC permitida en el tramo (bpm)
const MAX_SPEED_CV = 0.12;    // variación de velocidad permitida
const MAX_ABS_GRADE_PCT = 2;  // pendiente media máxima para considerar llano
const MIN_PLAUSIBLE = 25;
const MAX_PLAUSIBLE = 90;

const G = 9.81;
const AIR_DENSITY = 1.2;      // kg/m³
const DRIVETRAIN_EFF = 0.97;
const ACSM_SLOPE = 10.8;      // ml/kg/min por W/kg
const ACSM_REST_ML = 7;       // término de reposo de la ecuación ACSM
const VO2_RESTING = 3.5;      // ml/kg/min

export type Vo2Status =
  | 'ok'
  | 'sin_hr'
  | 'sin_tramo_estable'
  | 'baja_intensidad'
  | 'fuera_de_rango';

export interface Vo2TestResult {
  status: Vo2Status;
  message: string;
  vo2max?: number;      // ml/kg/min
  vo2Work?: number;     // VO₂ del tramo (ml/kg/min)
  avgPowerW?: number;   // potencia estimada del tramo
  meanHrBpm?: number;
  pctFcr?: number;      // 0–1
  durationSec?: number;
  startKm?: number;
  endKm?: number;
}

export interface Vo2TestEntry {
  rideId: string;
  name: string;
  dateIso: string;
  result: Vo2TestResult;
}

export interface Vo2Summary {
  entries: Vo2TestEntry[];   // intentos marcados, de más antiguo a más reciente
  currentVo2max?: number;    // mediana de los últimos 3 intentos válidos
}

/** Lee los parámetros de la bici desde localStorage, con valores por defecto. */
export function loadVo2Params(): Vo2Params {
  try {
    const raw = localStorage.getItem(VO2_PARAMS_KEY);
    if (!raw) return { ...DEFAULT_VO2_PARAMS };
    const parsed = JSON.parse(raw) as Partial<Vo2Params>;
    return {
      bikeWeightKg: clampOr(parsed.bikeWeightKg, DEFAULT_VO2_PARAMS.bikeWeightKg, 3, 30),
      cdaM2: clampOr(parsed.cdaM2, DEFAULT_VO2_PARAMS.cdaM2, 0.15, 0.7),
      crr: clampOr(parsed.crr, DEFAULT_VO2_PARAMS.crr, 0.001, 0.02),
    };
  } catch {
    return { ...DEFAULT_VO2_PARAMS };
  }
}

/** Guarda los parámetros de la bici. Los errores de almacenamiento se ignoran. */
export function saveVo2Params(params: Vo2Params): void {
  try {
    localStorage.setItem(VO2_PARAMS_KEY, JSON.stringify(params));
  } catch {
    // almacenamiento no disponible: se usan los valores en memoria
  }
}

function clampOr(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : fallback;
}

/** Velocidad (m/s) con diferencia centrada sobre ±3 muestras. NaN si no se puede calcular. */
function speedSeries(points: TrackPoint[]): number[] {
  const n = points.length;
  const out = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - 3);
    const hi = Math.min(n - 1, i + 3);
    const dt = points[hi].timeSec - points[lo].timeSec;
    const dd = points[hi].distanceM - points[lo].distanceM;
    if (dt > 0 && Number.isFinite(dd) && dd >= 0) out[i] = dd / dt;
  }
  return out;
}

/**
 * Estima VO₂ máx. para una salida. Devuelve siempre un resultado con mensaje
 * en español, incluso cuando no se puede calcular.
 */
export function estimateVo2FromRide(
  ride: Ride,
  settings: AthleteSettings,
  params: Vo2Params,
): Vo2TestResult {
  const pts = ride.points;
  if (pts.length < 2) {
    return { status: 'sin_tramo_estable', message: 'La salida no tiene datos suficientes.' };
  }

  const withHr = pts.filter((p) => typeof p.heartRateBpm === 'number' && p.heartRateBpm > 0).length;
  if (withHr / pts.length < 0.9) {
    return {
      status: 'sin_hr',
      message: 'Esta salida no tiene frecuencia cardíaca continua. Se necesita pulsómetro.',
    };
  }

  const n = pts.length;
  const t = pts.map((p) => p.timeSec);
  const v = speedSeries(pts);
  const massKg = settings.weightKg + params.bikeWeightKg;
  const restHr = settings.restingHrBpm;
  const maxHr = settings.maxHrBpm;

  // Muestra válida: pedaleando, con FC y sin hueco largo respecto a la anterior.
  const ok = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const hr = pts[i].heartRateBpm ?? 0;
    const gapOk = i === 0 || t[i] - t[i - 1] <= MAX_GAP_SEC;
    ok[i] = hr > 0 && Number.isFinite(v[i]) && v[i] >= MIN_MOVING_MS && gapOk ? 1 : 0;
  }

  // Potencia física estimada por muestra (W en el pedal).
  const power = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(v[i])) continue;
    const grade = pts[i].gradePct ?? 0;
    const theta = Math.atan(grade / 100);
    const rolling = params.crr * Math.cos(theta);
    const pWheel =
      v[i] * (massKg * G * (rolling + Math.sin(theta)) + 0.5 * AIR_DENSITY * params.cdaM2 * v[i] ** 2);
    power[i] = pWheel / DRIVETRAIN_EFF;
  }

  // Sumas acumuladas para evaluar ventanas en O(1).
  const cum = (arr: ArrayLike<number>) => {
    const out = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) out[i + 1] = out[i] + arr[i];
    return out;
  };
  const hrArr = pts.map((p) => p.heartRateBpm ?? 0);
  const vArr = Array.from(v, (x) => (Number.isFinite(x) ? x : 0));
  const gArr = pts.map((p) => Math.abs(p.gradePct ?? 0));
  const cOk = cum(ok);
  const cHr = cum(hrArr);
  const cHr2 = cum(hrArr.map((x) => x * x));
  const cV = cum(vArr);
  const cV2 = cum(vArr.map((x) => x * x));
  const cG = cum(gArr);
  const cP = cum(power);

  let best: { i: number; j: number; meanHr: number; sdHr: number; meanV: number; cvV: number; meanAbsG: number; meanP: number } | null = null;
  let sawStableCandidate = false;
  let j = 0;

  for (let i = 0; i < n; i++) {
    if (j < i) j = i;
    while (j < n && t[j] - t[i] < WINDOW_SEC) j++;
    if (j >= n) break;

    const len = j - i + 1;
    if (cOk[j + 1] - cOk[i] !== len) continue; // hay muestras no válidas en el tramo

    const meanHr = (cHr[j + 1] - cHr[i]) / len;
    const sdHr = Math.sqrt(Math.max(0, (cHr2[j + 1] - cHr2[i]) / len - meanHr * meanHr));
    const meanV = (cV[j + 1] - cV[i]) / len;
    const sdV = Math.sqrt(Math.max(0, (cV2[j + 1] - cV2[i]) / len - meanV * meanV));
    const cvV = meanV > 0 ? sdV / meanV : Infinity;
    const meanAbsG = (cG[j + 1] - cG[i]) / len;

    if (sdHr > MAX_HR_SD || cvV > MAX_SPEED_CV || meanAbsG > MAX_ABS_GRADE_PCT) continue;

    sawStableCandidate = true;
    // Entre tramos estables, nos quedamos con el de FC media más alta (esfuerzo más sostenido).
    if (!best || meanHr > best.meanHr) {
      best = { i, j, meanHr, sdHr, meanV, cvV, meanAbsG, meanP: (cP[j + 1] - cP[i]) / len };
    }
  }

  if (!best) {
    return {
      status: 'sin_tramo_estable',
      message:
        'No encontré 20 min seguidos con velocidad y FC estables en llano. Busca una salida con ritmo constante y sin paradas.',
    };
  }
  if (!sawStableCandidate) {
    return { status: 'sin_tramo_estable', message: 'No hay un tramo estable válido.' };
  }

  const pctFcr = (best.meanHr - restHr) / Math.max(1, maxHr - restHr);
  const durationSec = t[best.j] - t[best.i];
  const startKm = Number.isFinite(pts[best.i].distanceM) ? pts[best.i].distanceM / 1000 : undefined;
  const endKm = Number.isFinite(pts[best.j].distanceM) ? pts[best.j].distanceM / 1000 : undefined;
  const base = {
    avgPowerW: Math.round(best.meanP),
    meanHrBpm: Math.round(best.meanHr),
    pctFcr: Math.round(pctFcr * 100) / 100,
    durationSec,
    startKm,
    endKm,
  };

  if (pctFcr < MIN_PCT_FCR) {
    return {
      ...base,
      status: 'baja_intensidad',
      message: `El tramo estable llegó solo al ${Math.round(pctFcr * 100)} % de la reserva de FC. Para estimar VO₂ máx. necesitas al menos un ${Math.round(MIN_PCT_FCR * 100)} %.`,
    };
  }

  // Potencia → VO₂ del tramo (ACSM) → VO₂ máx. (reserva de FC).
  const wPerKg = best.meanP / settings.weightKg;
  const vo2Work = ACSM_SLOPE * wPerKg + ACSM_REST_ML;
  const vo2max = VO2_RESTING + (vo2Work - VO2_RESTING) / pctFcr;
  const rounded = Math.round(vo2max * 10) / 10;

  if (rounded < MIN_PLAUSIBLE || rounded > MAX_PLAUSIBLE) {
    return {
      ...base,
      status: 'fuera_de_rango',
      vo2Work: Math.round(vo2Work * 10) / 10,
      message: `El cálculo dio ${rounded} ml/kg/min, fuera del rango plausible. Revisa el peso, la bici y el CdA.`,
    };
  }

  return {
    ...base,
    status: 'ok',
    vo2max: rounded,
    vo2Work: Math.round(vo2Work * 10) / 10,
    message: `Estimado a partir de ${Math.round(durationSec / 60)} min estables con FC media ${Math.round(best.meanHr)} bpm.`,
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Resume solo las salidas marcadas como intento. Las salidas suaves no marcadas
 * no entran, así que no bajan la estimación.
 */
export function summarizeVo2Tests(
  rides: Ride[],
  settings: AthleteSettings,
  params: Vo2Params,
): Vo2Summary {
  const entries: Vo2TestEntry[] = rides
    .filter((r) => r.vo2Test === true)
    .map((r) => ({
      rideId: r.id,
      name: r.name,
      dateIso: r.dateIso,
      result: estimateVo2FromRide(r, settings, params),
    }))
    .sort((a, b) => (a.dateIso < b.dateIso ? -1 : a.dateIso > b.dateIso ? 1 : 0));

  const validValues = entries
    .filter((e) => e.result.status === 'ok' && e.result.vo2max !== undefined)
    .map((e) => e.result.vo2max as number)
    .slice(-3);

  return {
    entries,
    currentVo2max: validValues.length > 0 ? Math.round(median(validValues) * 10) / 10 : undefined,
  };
}
