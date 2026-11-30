import FitParser from 'fit-file-parser';
import type { AthleteSettings, Ride, TrackPoint } from '../types/ride';

type ParsedFit = Awaited<ReturnType<FitParser['parseAsync']>>;
type ParsedFitRecord = NonNullable<ParsedFit['records']>[number];
import {
  computeRideSummary,
  computeSplits,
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
  const splits = computeSplits(withGrades, 5);
  const points = downsampleTrackPoints(withGrades, 2000);

  const sessionStartMs = parseTimestampMs(parsed.sessions?.[0]?.start_time);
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
