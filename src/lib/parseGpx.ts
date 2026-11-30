import type { AthleteSettings, Ride, TrackPoint } from '../types/ride';
import {
  computeRideSummary,
  computeSplits,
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

/**
 * Parses a GPX file into an Etapa Ride using browser DOMParser.
 * Computes summary & splits on full resolution points, then downsamples >2000 points.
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
  const splits = computeSplits(withGrades, 5);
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
