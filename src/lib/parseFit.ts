import FitParser from 'fit-file-parser';
import type { AthleteSettings, Ride, RideSplit, RideSummary, TrackPoint } from '../types/ride';

type ParsedFit = Awaited<ReturnType<FitParser['parseAsync']>>;
type ParsedFitRecord = NonNullable<ParsedFit['records']>[number];
type ParsedFitLap = NonNullable<ParsedFit['laps']>[number];
import {
  computeElevationGain,
  computeRideSummary,
  downsampleTrackPoints,
  haversineDistanceM,
  populatePointGrades,
} from './analytics';

const SEMICIRCLE_TO_DEG = 180 / Math.pow(2, 31);

function normalizeCoordinate(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const deg = Math.abs(raw) > 180 ? raw * SEMICIRCLE_TO_DEG : raw;
  if (!Number.isFinite(deg) || Math.abs(deg) > 180 || deg === 0) return undefined;
  return Number(deg.toFixed(6));
}

function parseTimestampMs(ts: unknown): number | undefined {
  if (ts instanceof Date) {
    const ms = ts.getTime();
    return Number.isFinite(ms) ? ms : undefined;
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const ms = new Date(ts).getTime();
    return Number.isFinite(ms) ? ms : undefined;
  }
  return undefined;
}

function extractRecords(parsed: ParsedFit): ParsedFitRecord[] {
  if (Array.isArray(parsed.records) && parsed.records.length > 0) {
    return parsed.records;
  }

  const collected: ParsedFitRecord[] = [];
  const sessions = parsed.activity?.sessions ?? [];
  const laps = parsed.laps ?? sessions.flatMap((s) => s.laps ?? []);
  for (const lap of laps) {
    if (Array.isArray(lap.records)) {
      collected.push(...lap.records);
    }
  }
  return collected;
}

function formatFitRideName(fileName: string, parsed: ParsedFit): string {
  const baseName = fileName.replace(/\.fit$/i, '').replace(/[_-]+/g, ' ').trim();
  if (baseName) return baseName;
  const sessionName = parsed.sessions?.[0]?.sport;
  if (typeof sessionName === 'string' && sessionName.trim()) {
    return `Salida ${sessionName}`;
  }
  return 'Salida FIT';
}

function computeAverageFromPoints(
  points: TrackPoint[],
  accessor: (p: TrackPoint) => number | undefined,
): number | undefined {
  let weightedSum = 0;
  let totalDt = 0;
  let rawSum = 0;
  let rawCount = 0;

  for (let i = 0; i < points.length; i++) {
    const val = accessor(points[i]);
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    rawSum += val;
    rawCount += 1;

    if (i > 0) {
      const dt = points[i].timeSec - points[i - 1].timeSec;
      if (Number.isFinite(dt) && dt > 0 && dt <= 30) {
        weightedSum += val * dt;
        totalDt += dt;
      }
    }
  }

  if (totalDt > 0) return Math.round(weightedSum / totalDt);
  if (rawCount > 0) return Math.round(rawSum / rawCount);
  return undefined;
}

function isWholeRideLap(split: RideSplit, summary: RideSummary): boolean {
  const totalDistM = summary.distanceKm * 1000;
  return (
    (totalDistM > 0 && split.distanceM / totalDistM >= 0.95) ||
    (summary.movingTimeSec > 0 && split.durationSec / summary.movingTimeSec >= 0.95) ||
    (summary.elapsedTimeSec > 0 && split.durationSec / summary.elapsedTimeSec >= 0.95)
  );
}

/**
 * Extracts real device laps recorded by the bike computer in a .FIT file.
 * Discards single full-ride default laps emitted at session end.
 */
function extractFitLaps(
  parsed: ParsedFit,
  points: TrackPoint[],
  firstTimeMs: number | undefined,
  summary: RideSummary,
): RideSplit[] {
  const rawLaps: ParsedFitLap[] =
    Array.isArray(parsed.laps) && parsed.laps.length > 0
      ? parsed.laps
      : (parsed.activity?.sessions?.flatMap((s) => s.laps ?? []) ??
         parsed.sessions?.flatMap((s) => s.laps ?? []) ??
         []);

  if (rawLaps.length === 0) return [];

  const validLaps: RideSplit[] = [];

  for (const lap of rawLaps) {
    const lapStartMs = parseTimestampMs(lap.start_time);
    const lapEndMs = parseTimestampMs(lap.timestamp);
    const rawDuration = lap.total_timer_time ?? lap.total_elapsed_time;

    let durationSec = 0;
    if (typeof rawDuration === 'number' && Number.isFinite(rawDuration) && rawDuration > 0) {
      durationSec = Math.round(rawDuration);
    } else if (lapStartMs !== undefined && lapEndMs !== undefined && lapEndMs > lapStartMs) {
      durationSec = Math.round((lapEndMs - lapStartMs) / 1000);
    }

    let lapPoints: TrackPoint[] = [];
    if (firstTimeMs !== undefined && lapStartMs !== undefined) {
      const startSec = Math.max(0, (lapStartMs - firstTimeMs) / 1000);
      const endSec =
        lapEndMs !== undefined && lapEndMs > lapStartMs
          ? (lapEndMs - firstTimeMs) / 1000
          : startSec + durationSec;
      lapPoints = points.filter((p) => p.timeSec >= startSec - 0.5 && p.timeSec <= endSec + 0.5);
    }

    const fallbackDistM =
      lapPoints.length >= 2
        ? Math.max(0, Math.round(lapPoints[lapPoints.length - 1].distanceM - lapPoints[0].distanceM))
        : 0;
    const distanceM =
      typeof lap.total_distance === 'number' && Number.isFinite(lap.total_distance) && lap.total_distance >= 0
        ? Math.round(lap.total_distance)
        : fallbackDistM;

    if (durationSec < 1 || (durationSec < 2 && distanceM < 10)) {
      continue;
    }

    const rawSpeed = lap.enhanced_avg_speed ?? lap.avg_speed;
    const avgSpeedKmh =
      typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) && rawSpeed >= 0 && rawSpeed <= 120
        ? Number(rawSpeed.toFixed(1))
        : distanceM > 0 && durationSec > 0
          ? Number(((distanceM / 1000) / (durationSec / 3600)).toFixed(1))
          : 0;

    const elevationGainM =
      typeof lap.total_ascent === 'number' && Number.isFinite(lap.total_ascent) && lap.total_ascent >= 0
        ? Math.round(lap.total_ascent)
        : lapPoints.length >= 2
          ? computeElevationGain(lapPoints, 1.2)
          : 0;

    const avgPowerW =
      typeof lap.avg_power === 'number' &&
      Number.isFinite(lap.avg_power) &&
      lap.avg_power >= 0 &&
      lap.avg_power <= 2800
        ? Math.round(lap.avg_power)
        : computeAverageFromPoints(lapPoints, (p) => p.powerW);

    const avgHrBpm =
      typeof lap.avg_heart_rate === 'number' &&
      Number.isFinite(lap.avg_heart_rate) &&
      lap.avg_heart_rate > 25 &&
      lap.avg_heart_rate <= 245
        ? Math.round(lap.avg_heart_rate)
        : computeAverageFromPoints(lapPoints, (p) => p.heartRateBpm);

    const fracCad =
      typeof lap.avg_fractional_cadence === 'number' && Number.isFinite(lap.avg_fractional_cadence)
        ? lap.avg_fractional_cadence
        : 0;
    const avgCadenceRpm =
      typeof lap.avg_cadence === 'number' &&
      Number.isFinite(lap.avg_cadence) &&
      lap.avg_cadence >= 0 &&
      lap.avg_cadence <= 220
        ? Math.round(lap.avg_cadence + fracCad)
        : computeAverageFromPoints(lapPoints, (p) => p.cadenceRpm);

    const trigger =
      typeof lap.lap_trigger === 'string' && lap.lap_trigger.trim()
        ? lap.lap_trigger.trim()
        : undefined;

    const index = validLaps.length + 1;
    validLaps.push({
      index,
      label: `Parcial ${index}`,
      distanceM,
      durationSec,
      avgSpeedKmh,
      elevationGainM,
      avgPowerW,
      avgHrBpm,
      avgCadenceRpm,
      origin: 'device',
      trigger,
    });
  }

  if (validLaps.length === 0) return [];
  if (validLaps.length === 1) {
    const only = validLaps[0];
    const triggerLower = only.trigger?.toLowerCase();
    if (triggerLower !== 'manual' || isWholeRideLap(only, summary)) {
      return [];
    }
    return [only];
  }

  return validLaps;
}

/**
 * Parses a binary Garmin/Wahoo/Hammerhead .FIT file into an Etapa Ride.
 */
export async function parseFitFile(
  file: File,
  settings: AthleteSettings,
): Promise<Ride> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length < 14) {
    throw new Error(`El archivo "${file.name}" es demasiado pequeño para ser un .FIT válido.`);
  }

  const headerSize = bytes[0];
  if (headerSize !== 12 && headerSize !== 14) {
    throw new Error(`La cabecera de "${file.name}" no corresponde a un archivo .FIT válido.`);
  }

  const signature = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (signature !== '.FIT') {
    throw new Error(`El archivo "${file.name}" no tiene la firma .FIT esperada.`);
  }

  const ParserCtor =
    (FitParser as unknown as { default?: typeof FitParser }).default ?? FitParser;

  const parser = new ParserCtor({
    force: true,
    speedUnit: 'km/h',
    lengthUnit: 'm',
    temperatureUnit: 'celsius',
    elapsedRecordField: true,
    mode: 'list',
  });

  let parsed: ParsedFit;
  try {
    parsed = await parser.parseAsync(buffer);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`No se pudo leer el archivo .FIT "${file.name}": ${detail}`);
  }

  const records = extractRecords(parsed);
  if (records.length === 0) {
    throw new Error(
      `El archivo "${file.name}" no contiene registros de actividad (records).`,
    );
  }

  let firstTimeMs: number | undefined;
  let prevLat: number | undefined;
  let prevLon: number | undefined;
  let fallbackDistM = 0;
  let prevTimeSec = 0;

  const fullPoints: TrackPoint[] = [];

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const tsMs = parseTimestampMs(rec.timestamp);

    const recAny = rec as unknown as Record<string, unknown>;
    const rawElapsed = recAny.elapsed_time;

    let timeSec = 0;
    if (tsMs !== undefined) {
      if (firstTimeMs === undefined) firstTimeMs = tsMs;
      timeSec = Math.max(prevTimeSec, (tsMs - firstTimeMs) / 1000);
    } else if (typeof rawElapsed === 'number' && Number.isFinite(rawElapsed)) {
      timeSec = Math.max(prevTimeSec, rawElapsed);
    } else if (i > 0) {
      timeSec = prevTimeSec + 1;
    }

    const lat = normalizeCoordinate(rec.position_lat);
    const lon = normalizeCoordinate(rec.position_long);

    if (
      lat !== undefined &&
      lon !== undefined &&
      prevLat !== undefined &&
      prevLon !== undefined
    ) {
      const step = haversineDistanceM(prevLat, prevLon, lat, lon);
      if (Number.isFinite(step) && step < 5000) {
        fallbackDistM += step;
      }
    }

    const rawDist = rec.distance;
    const distanceM =
      typeof rawDist === 'number' && Number.isFinite(rawDist) && rawDist >= 0
        ? rawDist
        : fallbackDistM;

    const rawEle = rec.enhanced_altitude ?? rec.altitude;
    const elevationM =
      typeof rawEle === 'number' && Number.isFinite(rawEle) && rawEle > -500 && rawEle < 9000
        ? Number(rawEle.toFixed(1))
        : undefined;

    const rawPower = rec.power;
    const powerW =
      typeof rawPower === 'number' && Number.isFinite(rawPower) && rawPower >= 0 && rawPower <= 2800
        ? Math.round(rawPower)
        : undefined;

    const rawHr = rec.heart_rate;
    const heartRateBpm =
      typeof rawHr === 'number' && Number.isFinite(rawHr) && rawHr > 25 && rawHr <= 245
        ? Math.round(rawHr)
        : undefined;

    const rawCad = rec.cadence;
    const fracCad = typeof rec.fractional_cadence === 'number' ? rec.fractional_cadence : 0;
    const cadenceRpm =
      typeof rawCad === 'number' && Number.isFinite(rawCad) && rawCad >= 0 && rawCad <= 220
        ? Math.round(rawCad + fracCad)
        : undefined;

    const rawSpeed = rec.enhanced_speed ?? rec.speed;
    const speedKmh =
      typeof rawSpeed === 'number' && Number.isFinite(rawSpeed) && rawSpeed >= 0 && rawSpeed <= 120
        ? Number(rawSpeed.toFixed(1))
        : undefined;

    fullPoints.push({
      timeSec: Number(timeSec.toFixed(1)),
      distanceM: Number(distanceM.toFixed(1)),
      lat,
      lon,
      elevationM,
      powerW,
      heartRateBpm,
      cadenceRpm,
      speedKmh,
    });

    if (lat !== undefined && lon !== undefined) {
      prevLat = lat;
      prevLon = lon;
    }
    prevTimeSec = timeSec;
  }

  const withGrades = populatePointGrades(fullPoints);
  const summary = computeRideSummary(withGrades, settings);
  const points = downsampleTrackPoints(withGrades, 2000);

  const sessionStartMs = parseTimestampMs(parsed.sessions?.[0]?.start_time);
  const firstTrackMs = firstTimeMs ?? sessionStartMs;
  const splits = extractFitLaps(parsed, withGrades, firstTrackMs, summary);
  const dateIso =
    firstTimeMs !== undefined
      ? new Date(firstTimeMs).toISOString()
      : sessionStartMs !== undefined
        ? new Date(sessionStartMs).toISOString()
        : new Date(file.lastModified || Date.now()).toISOString();

  return {
    id: `fit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: formatFitRideName(file.name, parsed),
    dateIso,
    source: 'fit',
    fileName: file.name,
    summary,
    points,
    splits,
  };
}
