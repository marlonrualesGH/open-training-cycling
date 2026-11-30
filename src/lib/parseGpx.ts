import type { AthleteSettings, Ride, RideSplit, RideSummary, TrackPoint } from '../types/ride';
import {
  computeElevationGain,
  computeRideSummary,
  downsampleTrackPoints,
  haversineDistanceM,
  populatePointGrades,
} from './analytics';

function parseFiniteNumber(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const num = Number(raw.trim());
  return Number.isFinite(num) ? num : undefined;
}

function getDirectOrFirstText(parent: Element, localTagName: string): string | undefined {
  const children = parent.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const name = (child.localName || child.tagName.split(':').pop() || '').toLowerCase();
    if (name === localTagName) {
      const text = child.textContent?.trim();
      if (text) return text;
    }
  }
  return undefined;
}

function extractGpxExtensions(pt: Element): {
  heartRateBpm?: number;
  cadenceRpm?: number;
  powerW?: number;
} {
  let heartRateBpm: number | undefined;
  let cadenceRpm: number | undefined;
  let powerW: number | undefined;

  const descendants = pt.getElementsByTagName('*');
  for (let i = 0; i < descendants.length; i++) {
    const el = descendants[i];
    const local = (el.localName || el.tagName.split(':').pop() || '').toLowerCase();
    if (el.children.length > 0) continue;

    const val = parseFiniteNumber(el.textContent);
    if (val === undefined) continue;

    if (
      heartRateBpm === undefined &&
      (local === 'hr' || local === 'heartrate' || local === 'heart_rate') &&
      val > 25 &&
      val <= 245
    ) {
      heartRateBpm = Math.round(val);
    } else if (
      cadenceRpm === undefined &&
      (local === 'cad' || local === 'cadence') &&
      val >= 0 &&
      val <= 220
    ) {
      cadenceRpm = Math.round(val);
    } else if (
      powerW === undefined &&
      (local === 'power' || local === 'watts' || local === 'power_w') &&
      val >= 0 &&
      val <= 2800
    ) {
      powerW = Math.round(val);
    }
  }

  return { heartRateBpm, cadenceRpm, powerW };
}

function stripFileExtension(fileName: string): string {
  return fileName.replace(/\.(gpx|fit)$/i, '').replace(/[_-]+/g, ' ').trim();
}

function getLocalTagName(el: Element): string {
  return (el.localName || el.tagName.split(':').pop() || '').toLowerCase();
}

function parseIsoTimestampMs(raw: string | null | undefined): number | undefined {
  if (!raw) return undefined;
  const ms = Date.parse(raw.trim());
  return Number.isFinite(ms) ? ms : undefined;
}

function getAttributeCaseInsensitive(el: Element, names: string[]): string | undefined {
  const targets = new Set(names.map((n) => n.toLowerCase()));
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (targets.has(attr.name.toLowerCase())) {
      const val = attr.value.trim();
      if (val) return val;
    }
  }
  return undefined;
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

function collectExplicitLapElements(doc: Document): Element[] {
  const all = doc.getElementsByTagName('*');
  const lapSet = new Set<Element>();
  const result: Element[] = [];

  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (getLocalTagName(el) !== 'lap') continue;

    let parent = el.parentElement;
    let nested = false;
    while (parent) {
      if (lapSet.has(parent)) {
        nested = true;
        break;
      }
      parent = parent.parentElement;
    }
    if (nested) continue;

    lapSet.add(el);
    result.push(el);
  }

  return result;
}

/**
 * Extracts explicit <lap> elements from GPX extension blocks (e.g. Garmin/gpxdata).
 * Never synthesizes splits from <trkseg> or fixed distance intervals.
 */
function extractGpxLaps(
  doc: Document,
  points: TrackPoint[],
  firstTimestampMs: number | undefined,
  summary: RideSummary,
): RideSplit[] {
  const lapElements = collectExplicitLapElements(doc);
  if (lapElements.length === 0) return [];

  const validLaps: RideSplit[] = [];

  for (const lapEl of lapElements) {
    let startTimeMs = parseIsoTimestampMs(
      getAttributeCaseInsensitive(lapEl, ['startTime', 'start_time', 'start']),
    );
    let endTimeMs = parseIsoTimestampMs(
      getAttributeCaseInsensitive(lapEl, ['endTime', 'end_time', 'end']),
    );
    let rawDistanceM: number | undefined;
    let rawDurationSec: number | undefined;
    let rawElevationGainM: number | undefined;
    let rawPowerW: number | undefined;
    let rawHrBpm: number | undefined;
    let rawCadenceRpm: number | undefined;
    let trigger = getAttributeCaseInsensitive(lapEl, ['trigger', 'lap_trigger', 'lapTrigger']);
    let customLabel = getDirectOrFirstText(lapEl, 'name') ?? getDirectOrFirstText(lapEl, 'label');

    const descendants = lapEl.getElementsByTagName('*');
    for (let i = 0; i < descendants.length; i++) {
      const el = descendants[i];
      const local = getLocalTagName(el);
      const text = el.textContent?.trim();

      if (local === 'summary') {
        const kind = (el.getAttribute('name') || el.getAttribute('kind') || '').toLowerCase();
        const val = parseFiniteNumber(text);
        if (val !== undefined) {
          if (rawPowerW === undefined && kind.includes('power') && val >= 0 && val <= 2800) {
            rawPowerW = Math.round(val);
          } else if (
            rawHrBpm === undefined &&
            (kind.includes('heart') || kind === 'hr') &&
            val > 25 &&
            val <= 245
          ) {
            rawHrBpm = Math.round(val);
          } else if (
            rawCadenceRpm === undefined &&
            kind.includes('cadence') &&
            val >= 0 &&
            val <= 220
          ) {
            rawCadenceRpm = Math.round(val);
          }
        }
        continue;
      }

      if (local === 'trigger' || local === 'lap_trigger' || local === 'laptrigger') {
        if (!trigger) {
          trigger = el.getAttribute('kind')?.trim() || text || undefined;
        }
        continue;
      }

      if (startTimeMs === undefined && (local === 'starttime' || local === 'start_time' || local === 'start')) {
        startTimeMs = parseIsoTimestampMs(text);
        continue;
      }

      if (endTimeMs === undefined && (local === 'endtime' || local === 'end_time' || local === 'end')) {
        endTimeMs = parseIsoTimestampMs(text);
        continue;
      }

      if (!customLabel && (local === 'name' || local === 'label') && text) {
        customLabel = text;
        continue;
      }

      const num = parseFiniteNumber(text);
      if (num === undefined) continue;

      if (
        rawDistanceM === undefined &&
        (local === 'distance' || local === 'total_distance' || local === 'totaldistance' || local === 'distancem') &&
        num >= 0
      ) {
        rawDistanceM = num;
      } else if (
        rawDurationSec === undefined &&
        (local === 'timertime' ||
          local === 'total_timer_time' ||
          local === 'movingtime' ||
          local === 'elapsedtime' ||
          local === 'total_elapsed_time' ||
          local === 'duration' ||
          local === 'totaltimeseconds') &&
        num > 0
      ) {
        rawDurationSec = num;
      } else if (
        rawElevationGainM === undefined &&
        (local === 'totalascent' ||
          local === 'total_ascent' ||
          local === 'ascent' ||
          local === 'elevationgain' ||
          local === 'elevation_gain') &&
        num >= 0
      ) {
        rawElevationGainM = Math.round(num);
      } else if (
        rawPowerW === undefined &&
        (local === 'averagepower' ||
          local === 'avgpower' ||
          local === 'avg_power' ||
          local === 'power' ||
          local === 'watts') &&
        num >= 0 &&
        num <= 2800
      ) {
        rawPowerW = Math.round(num);
      } else if (
        rawHrBpm === undefined &&
        (local === 'averageheartratebpm' ||
          local === 'averageheartrate' ||
          local === 'avghr' ||
          local === 'avg_hr' ||
          local === 'avg_heart_rate') &&
        num > 25 &&
        num <= 245
      ) {
        rawHrBpm = Math.round(num);
      } else if (
        rawCadenceRpm === undefined &&
        (local === 'avgcadence' ||
          local === 'avg_cadence' ||
          local === 'averagecadence' ||
          local === 'cadence') &&
        num >= 0 &&
        num <= 220
      ) {
        rawCadenceRpm = Math.round(num);
      }
    }

    let durationSec = 0;
    if (rawDurationSec !== undefined) {
      durationSec = Math.round(rawDurationSec);
    } else if (startTimeMs !== undefined && endTimeMs !== undefined && endTimeMs > startTimeMs) {
      durationSec = Math.round((endTimeMs - startTimeMs) / 1000);
    }

    let lapPoints: TrackPoint[] = [];
    if (firstTimestampMs !== undefined && startTimeMs !== undefined) {
      const startSec = Math.max(0, (startTimeMs - firstTimestampMs) / 1000);
      const endSec =
        endTimeMs !== undefined && endTimeMs > startTimeMs
          ? (endTimeMs - firstTimestampMs) / 1000
          : startSec + durationSec;
      lapPoints = points.filter((p) => p.timeSec >= startSec - 0.5 && p.timeSec <= endSec + 0.5);
    }

    const fallbackDistM =
      lapPoints.length >= 2
        ? Math.max(0, Math.round(lapPoints[lapPoints.length - 1].distanceM - lapPoints[0].distanceM))
        : 0;
    const distanceM = rawDistanceM !== undefined ? Math.round(rawDistanceM) : fallbackDistM;

    if (durationSec < 1 || (durationSec < 2 && distanceM < 10)) {
      continue;
    }

    const avgSpeedKmh =
      distanceM > 0 && durationSec > 0
        ? Number(((distanceM / 1000) / (durationSec / 3600)).toFixed(1))
        : 0;

    const elevationGainM =
      rawElevationGainM !== undefined
        ? rawElevationGainM
        : lapPoints.length >= 2
          ? computeElevationGain(lapPoints, 1.2)
          : 0;

    const avgPowerW = rawPowerW ?? computeAverageFromPoints(lapPoints, (p) => p.powerW);
    const avgHrBpm = rawHrBpm ?? computeAverageFromPoints(lapPoints, (p) => p.heartRateBpm);
    const avgCadenceRpm = rawCadenceRpm ?? computeAverageFromPoints(lapPoints, (p) => p.cadenceRpm);

    const index = validLaps.length + 1;
    validLaps.push({
      index,
      label: customLabel || `Parcial ${index}`,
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
    const totalDistM = summary.distanceKm * 1000;
    const coversWholeRide =
      (totalDistM > 0 && only.distanceM / totalDistM >= 0.95) ||
      (summary.movingTimeSec > 0 && only.durationSec / summary.movingTimeSec >= 0.95) ||
      (summary.elapsedTimeSec > 0 && only.durationSec / summary.elapsedTimeSec >= 0.95);
    if (only.trigger?.toLowerCase() === 'session_end' || coversWholeRide) {
      return [];
    }
    return [only];
  }

  return validLaps;
}

/**
 * Parses a GPX file into an Etapa Ride using browser DOMParser.
 * Computes summary on full resolution points, extracts explicit <lap> elements if present,
 * and downsamples >2000 points.
 */
export async function parseGpxFile(
  file: File,
  settings: AthleteSettings,
): Promise<Ride> {
  const xmlText = await file.text();
  if (!xmlText.trim()) {
    throw new Error(`El archivo "${file.name}" está vacío.`);
  }

  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error(`El archivo "${file.name}" no contiene un XML GPX válido.`);
  }

  const trkpts = Array.from(doc.getElementsByTagName('trkpt'));
  const rawNodes = trkpts.length > 0 ? trkpts : Array.from(doc.getElementsByTagName('rtept'));

  if (rawNodes.length === 0) {
    throw new Error(
      `El archivo "${file.name}" no contiene puntos de ruta (<trkpt>) válidos.`,
    );
  }

  // Extract name & start date
  const trkEl = doc.getElementsByTagName('trk')[0];
  const metaEl = doc.getElementsByTagName('metadata')[0];
  const trackName =
    (trkEl ? getDirectOrFirstText(trkEl, 'name') : undefined) ??
    (metaEl ? getDirectOrFirstText(metaEl, 'name') : undefined) ??
    (stripFileExtension(file.name) || 'Salida GPX');

  const metaTimeRaw = metaEl ? getDirectOrFirstText(metaEl, 'time') : undefined;

  let firstTimestampMs: number | undefined;
  let prevLat: number | undefined;
  let prevLon: number | undefined;
  let prevTimeSec = 0;
  let cumulativeDistM = 0;

  const fullPoints: TrackPoint[] = [];

  for (let i = 0; i < rawNodes.length; i++) {
    const pt = rawNodes[i];
    const lat = parseFiniteNumber(pt.getAttribute('lat'));
    const lon = parseFiniteNumber(pt.getAttribute('lon'));
    const ele = parseFiniteNumber(getDirectOrFirstText(pt, 'ele'));
    const timeStr = getDirectOrFirstText(pt, 'time');
    const timeMs = timeStr ? Date.parse(timeStr) : NaN;

    let timeSec = 0;
    if (Number.isFinite(timeMs)) {
      if (firstTimestampMs === undefined) {
        firstTimestampMs = timeMs;
      }
      timeSec = Math.max(prevTimeSec, (timeMs - firstTimestampMs) / 1000);
    } else if (i > 0) {
      timeSec = prevTimeSec + 5;
    }

    let stepDistM = 0;
    if (
      lat !== undefined &&
      lon !== undefined &&
      prevLat !== undefined &&
      prevLon !== undefined
    ) {
      stepDistM = haversineDistanceM(prevLat, prevLon, lat, lon);
      if (Number.isFinite(stepDistM) && stepDistM < 5000) {
        cumulativeDistM += stepDistM;
      } else {
        stepDistM = 0;
      }
    }

    const dt = timeSec - prevTimeSec;
    let speedKmh: number | undefined;
    if (i > 0 && dt > 0 && dt <= 30) {
      const calcSpeed = (stepDistM / dt) * 3.6;
      if (Number.isFinite(calcSpeed) && calcSpeed <= 110) {
        speedKmh = Number(calcSpeed.toFixed(1));
      }
    }

    const { heartRateBpm, cadenceRpm, powerW } = extractGpxExtensions(pt);

    fullPoints.push({
      timeSec: Number(timeSec.toFixed(1)),
      distanceM: Number(cumulativeDistM.toFixed(1)),
      lat,
      lon,
      elevationM: ele !== undefined ? Number(ele.toFixed(1)) : undefined,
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

  if (fullPoints.length > 1 && fullPoints[0].speedKmh === undefined) {
    fullPoints[0].speedKmh = fullPoints[1].speedKmh ?? 0;
  }

  const withGrades = populatePointGrades(fullPoints);
  const summary = computeRideSummary(withGrades, settings);
  const splits = extractGpxLaps(doc, withGrades, firstTimestampMs, summary);
  const points = downsampleTrackPoints(withGrades, 2000);

  let dateIso: string;
  if (firstTimestampMs !== undefined && Number.isFinite(firstTimestampMs)) {
    dateIso = new Date(firstTimestampMs).toISOString();
  } else if (metaTimeRaw && Number.isFinite(Date.parse(metaTimeRaw))) {
    dateIso = new Date(Date.parse(metaTimeRaw)).toISOString();
  } else {
    dateIso = new Date(file.lastModified || Date.now()).toISOString();
  }

  return {
    id: `gpx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: trackName || 'Salida GPX',
    dateIso,
    source: 'gpx',
    fileName: file.name,
    summary,
    points,
    splits,
  };
}
